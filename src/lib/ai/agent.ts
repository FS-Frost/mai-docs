// One assistant turn with function calling. Read tools run at once and their results go back to the model; edit
// tools are validated and collected as a proposal (nothing changes until the user accepts it), and the model is
// told so. The file context is passed as part of the system instruction on every request, so history stays small
// and the model always sees the current state.
import { GeminiError, mergeParts, streamGenerate, type Content, type FnDecl, type Part, type Usage } from './gemini.ts';

export type ProposedOp = { name: string; args: Record<string, unknown>; summary: string };

export type Tool = {
	decl: FnDecl;
	/** ask: a question for the user (ask_user); the turn ends and the user's next message is its answer. */
	kind: 'read' | 'edit' | 'ask';
	/**
	 * read: returns the result. edit: validates (throw = rejected, message goes to the model) and returns a summary,
	 * or { summary, extra } where extra is merged into the stored op args (not sent to the model).
	 */
	run: (args: Record<string, unknown>) => unknown;
};

export type TurnInput = {
	key: string;
	model: string;
	history: Content[];
	user: string;
	/** Images the user attached to this message (inlineData parts, sent after the text). */
	images?: Part[];
	system: string;
	tools: Tool[];
	signal?: AbortSignal;
	onText?: (text: string) => void;
	maxSteps?: number;
	fetchFn?: typeof fetch;
};

/** A clarifying question shown with clickable options; `answer` is filled once the user replies. */
export type AskSpec = { question: string; options: string[]; multi?: boolean; answer?: string };

export type TurnResult = { history: Content[]; text: string; ops: ProposedOp[]; usage: Usage; ask?: AskSpec };

export const ASK_TOOL_NAME = 'ask_user';

/** Shared clarifying-question tool (every editor). Validates and normalizes the options. */
export const ASK_TOOL: Tool = {
	decl: {
		name: ASK_TOOL_NAME,
		description:
			'Ask the user a clarifying question with 2-6 short answer options they can click (they can also type their own answer). Use it instead of asking in plain text whenever the possible answers can be listed. Ends your turn: the answer comes back as this call\'s result.',
		parameters: {
			type: 'object',
			properties: {
				question: { type: 'string', description: 'The question, short, in the user\'s language.' },
				options: { type: 'array', items: { type: 'string' }, description: '2-6 short, distinct answers (a few words each).' },
				multi: { type: 'boolean', description: 'true only when several options may be chosen together.' }
			},
			required: ['question', 'options']
		}
	},
	kind: 'ask',
	run: (a) => askSpec(a)
};

/** Normalizes ask_user arguments (trimmed, deduplicated, 2-6 options of at most 80 characters), or throws. */
export function askSpec(a: Record<string, unknown>): AskSpec {
	const question = String(a.question ?? '').trim();
	if (!question) throw new Error('question is required');
	const raw = Array.isArray(a.options) ? a.options : [];
	const options = [...new Set(raw.map((o) => String(o ?? '').trim()).filter(Boolean))];
	if (options.length < 2 || options.length > 6) throw new Error('give between 2 and 6 options');
	if (options.some((o) => o.length > 80)) throw new Error('options must be short (80 characters at most)');
	return a.multi === true ? { question, options, multi: true } : { question, options };
}

/**
 * The ask_user call still waiting for its answer at the end of the history: the call's id, and the user content
 * right after it that holds the other calls' responses (if any).
 */
export function pendingAsk(h: Content[]): { id?: string; after?: Content } | null {
	let i = h.length - 1;
	if (i >= 0 && h[i].role === 'user') i--;
	const model = h[i];
	if (!model || model.role !== 'model') return null;
	const calls = model.parts.filter((p) => p.functionCall?.name === ASK_TOOL_NAME).map((p) => p.functionCall!);
	if (!calls.length) return null;
	// Extra or invalid ask_user calls were answered with an error at once; the open one has no response yet.
	const after = h[i + 1];
	const answered = after?.parts.filter((p) => p.functionResponse?.name === ASK_TOOL_NAME).length ?? 0;
	if (answered >= calls.length) return null;
	return { id: calls[0].id, after };
}

export const PROPOSED_NOTE = 'Proposed: shown to the user for review. It is applied only if they accept it; do not say it is already done.';

export async function runTurn(t: TurnInput): Promise<TurnResult> {
	// The user's message answers a pending ask_user (clicked option or typed text): it goes back as its result.
	const history: Content[] = t.history.map((c) => ({ ...c, parts: [...c.parts] }));
	const pending = pendingAsk(history);
	if (pending) {
		const part: Part = { functionResponse: { name: ASK_TOOL_NAME, response: { answer: t.user }, ...(pending.id ? { id: pending.id } : {}) } };
		const after = pending.after ? history[history.length - 1] : null;
		if (after) after.parts.push(part, ...(t.images ?? []));
		else history.push({ role: 'user', parts: [part, ...(t.images ?? [])] });
	} else history.push({ role: 'user', parts: [{ text: t.user }, ...(t.images ?? [])] });
	let ask: AskSpec | undefined;
	const ops: ProposedOp[] = [];
	const usage: Usage = { prompt: 0, output: 0, total: 0 };
	const byName = new Map(t.tools.map((x) => [x.decl.name, x]));
	let text = '';
	for (let step = 0; step < (t.maxSteps ?? 8); step++) {
		const parts: Part[] = [];
		// Usage metadata is cumulative within a call: keep the last one and add it once.
		let callUsage: Usage | undefined;
		for await (const chunk of streamGenerate({ key: t.key, model: t.model, contents: history, system: t.system, tools: t.tools.map((x) => x.decl), signal: t.signal }, t.fetchFn)) {
			mergeParts(parts, chunk.parts);
			if (chunk.usage) callUsage = chunk.usage;
			const shown = parts.filter((p) => typeof p.text === 'string' && !p.thought).map((p) => p.text).join('');
			if (shown) t.onText?.(text + shown);
		}
		if (callUsage) {
			usage.prompt += callUsage.prompt;
			usage.output += callUsage.output;
			usage.total += callUsage.total;
		}
		if (!parts.length) parts.push({ text: '' });
		history.push({ role: 'model', parts });
		text += parts.filter((p) => typeof p.text === 'string' && !p.thought).map((p) => p.text).join('');
		const calls = parts.filter((p) => p.functionCall).map((p) => p.functionCall!);
		if (!calls.length) return { history, text, ops, usage };
		const responses: Part[] = [];
		let asked = false;
		for (const c of calls) {
			const tool = byName.get(c.name);
			const args = c.args ?? {};
			let response: Record<string, unknown>;
			try {
				if (!tool) throw new Error(`Unknown tool ${c.name}`);
				if (tool.kind === 'ask' && ask) throw new Error('Only one question at a time: wait for the answer to the first one.');
				const r = await tool.run(args);
				if (tool.kind === 'ask') {
					// No response yet: the user's answer becomes it on the next turn.
					ask = r as AskSpec;
					asked = true;
					continue;
				}
				if (tool.kind === 'edit') {
					const o = r as { summary?: string; extra?: Record<string, unknown> } | string | undefined;
					const summary = typeof o === 'object' && o ? String(o.summary ?? c.name) : String(o ?? c.name);
					ops.push({ name: c.name, args: { ...args, ...(typeof o === 'object' && o?.extra ? o.extra : {}) }, summary });
					response = { status: PROPOSED_NOTE };
				} else response = { result: r as unknown };
			} catch (e) {
				if (e instanceof GeminiError) throw e;
				response = { error: (e as Error)?.message ?? String(e) };
			}
			responses.push({ functionResponse: { name: c.name, response, ...(c.id ? { id: c.id } : {}) } });
		}
		if (responses.length) history.push({ role: 'user', parts: responses });
		if (asked) return { history, text, ops, usage, ask };
	}
	return { history, text, ops, usage };
}

/** Keeps the last `max` contents, starting at a user turn with text (never at a function response). */
export function trimHistory(h: Content[], max = 40): Content[] {
	if (h.length <= max) return h;
	let i = h.length - max;
	while (i < h.length && !(h[i].role === 'user' && h[i].parts.some((p) => typeof p.text === 'string'))) i++;
	return h.slice(i);
}
