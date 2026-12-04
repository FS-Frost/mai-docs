// One assistant turn with function calling. Read tools run at once and their results go back to the model; edit
// tools are validated and collected as a proposal (nothing changes until the user accepts it), and the model is
// told so. The file context is passed as part of the system instruction on every request, so history stays small
// and the model always sees the current state.
import { GeminiError, mergeParts, streamGenerate, type Content, type FnDecl, type Part, type Usage } from './gemini.ts';

export type ProposedOp = { name: string; args: Record<string, unknown>; summary: string };

export type Tool = {
	decl: FnDecl;
	kind: 'read' | 'edit';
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
	system: string;
	tools: Tool[];
	signal?: AbortSignal;
	onText?: (text: string) => void;
	maxSteps?: number;
	fetchFn?: typeof fetch;
};

export type TurnResult = { history: Content[]; text: string; ops: ProposedOp[]; usage: Usage };

export const PROPOSED_NOTE = 'Proposed: shown to the user for review. It is applied only if they accept it; do not say it is already done.';

export async function runTurn(t: TurnInput): Promise<TurnResult> {
	const history: Content[] = [...t.history, { role: 'user', parts: [{ text: t.user }] }];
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
		for (const c of calls) {
			const tool = byName.get(c.name);
			const args = c.args ?? {};
			let response: Record<string, unknown>;
			try {
				if (!tool) throw new Error(`Unknown tool ${c.name}`);
				const r = await tool.run(args);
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
		history.push({ role: 'user', parts: responses });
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
