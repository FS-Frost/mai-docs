// Gemini REST client (browser, user's API key; no SDK). Streaming generateContent over SSE with function calling,
// models.list, and errors mapped to kinds the UI can explain. `fetchFn` is injectable for tests.

export const API = 'https://generativelanguage.googleapis.com/v1beta';

export type FnCall = { name: string; args?: Record<string, unknown>; id?: string };
/** A content part as the API returns it; unknown fields (thought signatures…) are kept and sent back as-is. */
export type Part = {
	text?: string;
	thought?: boolean;
	thoughtSignature?: string;
	functionCall?: FnCall;
	functionResponse?: { name: string; response: Record<string, unknown>; id?: string };
	[k: string]: unknown;
};
export type Content = { role: 'user' | 'model'; parts: Part[] };

/** OpenAPI-subset schema accepted by function declarations. */
export type Schema = {
	type: 'object' | 'string' | 'number' | 'integer' | 'boolean' | 'array';
	description?: string;
	enum?: string[];
	properties?: Record<string, Schema>;
	required?: string[];
	items?: Schema;
};
export type FnDecl = { name: string; description: string; parameters?: Schema };

export type Usage = { prompt: number; output: number; total: number };

export type ErrorKind = 'key' | 'quota' | 'model' | 'blocked' | 'network' | 'offline' | 'aborted' | 'other';
export class GeminiError extends Error {
	constructor(
		readonly kind: ErrorKind,
		message: string,
		readonly status = 0
	) {
		super(message);
	}
}

type Fetch = typeof fetch;

export function errorFrom(status: number, body: string): GeminiError {
	let msg = body.slice(0, 300);
	let reason = '';
	try {
		const j = JSON.parse(body) as { error?: { message?: string; status?: string; details?: { reason?: string }[] } };
		msg = j.error?.message ?? msg;
		reason = `${j.error?.status ?? ''} ${(j.error?.details ?? []).map((d) => d.reason ?? '').join(' ')}`;
	} catch {
		/* not JSON */
	}
	const text = `${reason} ${msg}`;
	if (/API_KEY_INVALID|API key not valid|PERMISSION_DENIED|UNAUTHENTICATED/i.test(text) || status === 401 || status === 403) return new GeminiError('key', msg, status);
	if (status === 429 || /RESOURCE_EXHAUSTED|quota/i.test(text)) return new GeminiError('quota', msg, status);
	if (status === 404 || /not found|is not supported/i.test(text)) return new GeminiError('model', msg, status);
	return new GeminiError('other', msg, status);
}

async function call(url: string, init: RequestInit, key: string, fetchFn: Fetch): Promise<Response> {
	if (typeof navigator !== 'undefined' && navigator.onLine === false) throw new GeminiError('offline', 'offline');
	let res: Response;
	try {
		res = await fetchFn(url, { ...init, headers: { ...(init.headers ?? {}), 'x-goog-api-key': key } });
	} catch (e) {
		if ((e as Error)?.name === 'AbortError') throw new GeminiError('aborted', 'aborted');
		throw new GeminiError('network', (e as Error)?.message ?? 'network');
	}
	if (!res.ok) throw errorFrom(res.status, await res.text().catch(() => ''));
	return res;
}

export type ModelInfo = { id: string; name: string; input: number };

/** Models usable for generateContent with this key (Gemini text models only), newest first. */
export async function listModels(key: string, fetchFn: Fetch = fetch): Promise<ModelInfo[]> {
	const out: ModelInfo[] = [];
	let page = '';
	for (let i = 0; i < 5; i++) {
		const res = await call(`${API}/models?pageSize=200${page ? `&pageToken=${encodeURIComponent(page)}` : ''}`, { method: 'GET' }, key, fetchFn);
		const j = (await res.json()) as { models?: { name: string; displayName?: string; inputTokenLimit?: number; supportedGenerationMethods?: string[] }[]; nextPageToken?: string };
		for (const m of j.models ?? []) {
			const id = m.name.replace(/^models\//, '');
			if (!/^gemini/i.test(id) || !m.supportedGenerationMethods?.includes('generateContent')) continue;
			if (/image|tts|audio|live|embedding|vision/i.test(id)) continue;
			out.push({ id, name: m.displayName || id, input: m.inputTokenLimit ?? 0 });
		}
		if (!j.nextPageToken) break;
		page = j.nextPageToken;
	}
	return out.sort((a, b) => versionOf(b.id) - versionOf(a.id) || a.id.localeCompare(b.id));
}

const versionOf = (id: string) => Number(/gemini-(\d+(?:\.\d+)?)/i.exec(id)?.[1] ?? 0);

/** Default: the newest stable "flash" model (not lite, not preview/experimental), else the newest flash, else the first. */
export function defaultModel(models: ModelInfo[]): string | undefined {
	const flash = models.filter((m) => /flash/i.test(m.id) && !/lite/i.test(m.id));
	const stable = flash.filter((m) => !/preview|exp|latest|\d{3,}$/i.test(m.id));
	return (stable[0] ?? flash[0] ?? models[0])?.id;
}

export type GenRequest = {
	key: string;
	model: string;
	contents: Content[];
	system?: string;
	tools?: FnDecl[];
	temperature?: number;
	signal?: AbortSignal;
};

export type Chunk = { parts: Part[]; usage?: Usage; finish?: string };

/** Splits an SSE stream into the JSON payloads of its `data:` events. Returns the payloads and the unparsed rest. */
export function parseSSE(buffer: string): { events: string[]; rest: string } {
	const events: string[] = [];
	const norm = buffer.replace(/\r\n/g, '\n');
	const blocks = norm.split('\n\n');
	const rest = blocks.pop() ?? '';
	for (const b of blocks) {
		const data = b
			.split('\n')
			.filter((l) => l.startsWith('data:'))
			.map((l) => l.slice(5).trimStart())
			.join('\n');
		if (data && data !== '[DONE]') events.push(data);
	}
	return { events, rest };
}

function chunkOf(payload: string): Chunk {
	const j = JSON.parse(payload) as {
		candidates?: { content?: { parts?: Part[] }; finishReason?: string }[];
		usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number; totalTokenCount?: number };
		promptFeedback?: { blockReason?: string };
		error?: { message?: string };
	};
	if (j.error) throw new GeminiError('other', j.error.message ?? 'error');
	if (j.promptFeedback?.blockReason) throw new GeminiError('blocked', j.promptFeedback.blockReason);
	const c = j.candidates?.[0];
	const u = j.usageMetadata;
	return {
		parts: c?.content?.parts ?? [],
		finish: c?.finishReason,
		usage: u ? { prompt: u.promptTokenCount ?? 0, output: u.candidatesTokenCount ?? 0, total: u.totalTokenCount ?? 0 } : undefined
	};
}

export function requestBody(r: GenRequest) {
	return {
		contents: r.contents,
		...(r.system ? { systemInstruction: { parts: [{ text: r.system }] } } : {}),
		...(r.tools?.length ? { tools: [{ functionDeclarations: r.tools }] } : {}),
		generationConfig: { temperature: r.temperature ?? 0.4 }
	};
}

/** Streams a generateContent call: one chunk per SSE event. */
export async function* streamGenerate(r: GenRequest, fetchFn: Fetch = fetch): AsyncGenerator<Chunk> {
	const res = await call(
		`${API}/models/${encodeURIComponent(r.model)}:streamGenerateContent?alt=sse`,
		{ method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(requestBody(r)), signal: r.signal },
		r.key,
		fetchFn
	);
	if (!res.body) {
		const text = await res.text();
		for (const e of parseSSE(`${text}\n\n`).events) yield chunkOf(e);
		return;
	}
	const reader = res.body.getReader();
	const dec = new TextDecoder();
	let buf = '';
	try {
		for (;;) {
			let step: Awaited<ReturnType<typeof reader.read>>;
			try {
				step = await reader.read();
			} catch (e) {
				if ((e as Error)?.name === 'AbortError') throw new GeminiError('aborted', 'aborted');
				throw new GeminiError('network', (e as Error)?.message ?? 'network');
			}
			if (step.done) break;
			buf += dec.decode(step.value, { stream: true });
			const { events, rest } = parseSSE(buf);
			buf = rest;
			for (const e of events) yield chunkOf(e);
		}
		const { events } = parseSSE(`${buf}\n\n`);
		for (const e of events) yield chunkOf(e);
	} finally {
		reader.releaseLock();
	}
}

/** Merges streamed parts: consecutive plain text joins; thought text is dropped; everything else is kept as sent. */
export function mergeParts(into: Part[], incoming: Part[]) {
	for (const p of incoming) {
		if (p.thought && p.text !== undefined && !p.thoughtSignature) continue;
		const last = into[into.length - 1];
		const plain = (x: Part | undefined) => !!x && typeof x.text === 'string' && !x.functionCall && !x.thought && Object.keys(x).every((k) => k === 'text' || k === 'thoughtSignature');
		if (plain(p) && plain(last) && !p.thoughtSignature) last!.text += p.text!;
		else into.push({ ...p });
	}
	return into;
}
