// Assistant core: Gemini REST client (SSE, errors, models), agent loop with function calling, history trimming,
// safe Markdown, conversations in IndexedDB, and document edit ops on ProseMirror transactions.
import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, test } from 'bun:test';
import { getSchema } from '@tiptap/core';
import { EditorState, TextSelection } from '@tiptap/pm/state';
import { defaultModel, errorFrom, GeminiError, listModels, mergeParts, parseSSE, streamGenerate, type Part } from '../src/lib/ai/gemini.ts';
import { ASK_TOOL, askSpec, pendingAsk, PROPOSED_NOTE, runTurn, trimHistory, type Tool } from '../src/lib/ai/agent.ts';
import { fitSize, imageParts, isImageFile, room } from '../src/lib/ai/images.ts';
import { mdToHtml } from '../src/lib/ai/md.ts';
import { clip, systemPrompt } from '../src/lib/ai/prompt.ts';
import { deleteChats, listChats, MAX_CHATS, newChat, saveChat } from '../src/lib/ai/chats.ts';
import { applyDocOp, findText, sectionOf, type DocSel } from '../src/lib/ai/doc-ops.ts';
import { db } from '../src/lib/storage/db.ts';
import { createFile, deleteForever } from '../src/lib/storage/library.ts';
import { schemaExtensions } from '../src/lib/docs/extensions/index.ts';
import { jsonToMarkdown, markdownToJSON } from '../src/lib/docs/io/markdown.ts';

const enc = new TextEncoder();
/** Fake fetch answering with SSE bodies (each split in awkward chunks), recording requests. */
function fakeFetch(answers: (Part[] | { status: number; body: string })[]) {
	const calls: { url: string; init: RequestInit }[] = [];
	const fn = (async (url: string, init: RequestInit) => {
		calls.push({ url, init });
		const a = answers.shift();
		if (!a) throw new Error('no more answers');
		if (!Array.isArray(a)) return new Response(a.body, { status: a.status });
		const events = a.map((p, i) => `data: ${JSON.stringify({ candidates: [{ content: { role: 'model', parts: [p] } }], usageMetadata: { promptTokenCount: 10, candidatesTokenCount: i + 1, totalTokenCount: 11 + i } })}\r\n\r\n`).join('');
		const bytes = enc.encode(events);
		const body = new ReadableStream<Uint8Array>({
			start(c) {
				for (let i = 0; i < bytes.length; i += 7) c.enqueue(bytes.slice(i, i + 7));
				c.close();
			}
		});
		return new Response(body, { status: 200, headers: { 'content-type': 'text/event-stream' } });
	}) as unknown as typeof fetch;
	return { fn, calls };
}

describe('gemini client', () => {
	test('SSE parsing keeps the incomplete tail', () => {
		const r = parseSSE('data: {"a":1}\n\ndata: {"b"');
		expect(r.events).toEqual(['{"a":1}']);
		expect(r.rest).toBe('data: {"b"');
	});
	test('streamed text joins; thoughts are dropped; function calls kept with their signature', () => {
		const parts: Part[] = [];
		mergeParts(parts, [{ text: 'Ho' }]);
		mergeParts(parts, [{ text: 'la', thought: true }, { text: '!' }]);
		mergeParts(parts, [{ functionCall: { name: 'x', args: {} }, thoughtSignature: 'sig' }]);
		expect(parts).toEqual([{ text: 'Ho!' }, { functionCall: { name: 'x', args: {} }, thoughtSignature: 'sig' }]);
	});
	test('errors map to kinds', () => {
		expect(errorFrom(400, JSON.stringify({ error: { message: 'API key not valid. Please pass a valid API key.', status: 'INVALID_ARGUMENT', details: [{ reason: 'API_KEY_INVALID' }] } })).kind).toBe('key');
		expect(errorFrom(429, '{"error":{"message":"Resource has been exhausted","status":"RESOURCE_EXHAUSTED"}}').kind).toBe('quota');
		expect(errorFrom(404, '{"error":{"message":"models/foo is not found"}}').kind).toBe('model');
		expect(errorFrom(500, 'boom').kind).toBe('other');
	});
	test('models: text Gemini models only, newest first; default = newest stable flash', async () => {
		const { fn, calls } = fakeFetch([]);
		const f = (async (url: string, init: RequestInit) => {
			calls.push({ url, init });
			return Response.json({
				models: [
					{ name: 'models/gemini-2.0-flash', supportedGenerationMethods: ['generateContent'] },
					{ name: 'models/gemini-2.5-pro', supportedGenerationMethods: ['generateContent'] },
					{ name: 'models/gemini-2.5-flash', supportedGenerationMethods: ['generateContent'] },
					{ name: 'models/gemini-2.5-flash-lite', supportedGenerationMethods: ['generateContent'] },
					{ name: 'models/gemini-2.5-flash-preview-tts', supportedGenerationMethods: ['generateContent'] },
					{ name: 'models/text-embedding-004', supportedGenerationMethods: ['embedContent'] }
				]
			});
		}) as unknown as typeof fetch;
		void fn;
		const m = await listModels('KEY', f);
		expect(m.map((x) => x.id)).toEqual(['gemini-2.5-flash', 'gemini-2.5-flash-lite', 'gemini-2.5-pro', 'gemini-2.0-flash']);
		expect(defaultModel(m)).toBe('gemini-2.5-flash');
		expect((calls[0].init.headers as Record<string, string>)['x-goog-api-key']).toBe('KEY');
	});
	test('stream request: body, header, chunks split mid-event', async () => {
		const { fn, calls } = fakeFetch([[{ text: 'Hola ' }, { text: 'mundo' }]]);
		const chunks = [];
		for await (const c of streamGenerate({ key: 'K', model: 'gemini-x', contents: [{ role: 'user', parts: [{ text: 'hi' }] }], system: 'SYS', tools: [{ name: 't', description: 'd' }] }, fn)) chunks.push(c);
		expect(chunks.map((c) => c.parts[0].text)).toEqual(['Hola ', 'mundo']);
		expect(calls[0].url).toContain('/models/gemini-x:streamGenerateContent?alt=sse');
		const body = JSON.parse(String(calls[0].init.body));
		expect(body.systemInstruction.parts[0].text).toBe('SYS');
		expect(body.tools[0].functionDeclarations[0].name).toBe('t');
	});
	test('HTTP errors become GeminiError', async () => {
		const { fn } = fakeFetch([{ status: 403, body: '{"error":{"message":"denied","status":"PERMISSION_DENIED"}}' }]);
		const it = streamGenerate({ key: 'K', model: 'm', contents: [] }, fn);
		await expect(it.next()).rejects.toBeInstanceOf(GeminiError);
	});
});

describe('agent', () => {
	test('read tools answer the model, edit tools become a proposal, the text ends the turn', async () => {
		const reads: unknown[] = [];
		const tools: Tool[] = [
			{ decl: { name: 'get_doc', description: '' }, kind: 'read', run: (a) => (reads.push(a), 'DOC TEXT') },
			{ decl: { name: 'edit', description: '' }, kind: 'edit', run: (a) => ({ summary: `edit ${String(a.x)}`, extra: { _sel: 1 } }) },
			{ decl: { name: 'bad', description: '' }, kind: 'edit', run: () => { throw new Error('nope'); } }
		];
		const { fn, calls } = fakeFetch([
			[{ functionCall: { name: 'get_doc', args: { q: 1 } } }],
			[{ functionCall: { name: 'edit', args: { x: 'A' } } }, { functionCall: { name: 'bad', args: {} } }],
			[{ text: 'Propongo ' }, { text: 'un cambio.' }]
		]);
		const seen: string[] = [];
		const r = await runTurn({ key: 'K', model: 'm', history: [], user: 'cambia', system: 'S', tools, fetchFn: fn, onText: (s) => seen.push(s) });
		expect(r.text).toBe('Propongo un cambio.');
		expect(r.ops).toEqual([{ name: 'edit', args: { x: 'A', _sel: 1 }, summary: 'edit A' }]);
		expect(reads).toEqual([{ q: 1 }]);
		expect(r.history.map((c) => c.role)).toEqual(['user', 'model', 'user', 'model', 'user', 'model']);
		const resp = r.history[4].parts.map((p) => p.functionResponse?.response);
		expect(resp).toEqual([{ status: PROPOSED_NOTE }, { error: 'nope' }]);
		// The stored args extra never goes back to the model.
		expect(JSON.stringify(JSON.parse(String(calls[2].init.body)).contents)).not.toContain('_sel');
		expect(r.usage.total).toBe(11 + 12 + 12);
		expect(seen.at(-1)).toBe('Propongo un cambio.');
	});
	test('history trimming starts at a user text turn', () => {
		const h = [
			{ role: 'user' as const, parts: [{ text: 'a' }] },
			{ role: 'model' as const, parts: [{ functionCall: { name: 'x' } }] },
			{ role: 'user' as const, parts: [{ functionResponse: { name: 'x', response: {} } }] },
			{ role: 'model' as const, parts: [{ text: 'b' }] },
			{ role: 'user' as const, parts: [{ text: 'c' }] },
			{ role: 'model' as const, parts: [{ text: 'd' }] }
		];
		expect(trimHistory(h, 4).map((c) => c.parts[0].text ?? '·')).toEqual(['c', 'd']);
		expect(trimHistory(h, 10)).toBe(h);
	});
	test('system prompt and clipping', () => {
		expect(clip('abcdef', 3)).toEqual({ text: 'abc\n[… 3 more characters not included]', clipped: true });
		const s = systemPrompt({ lang: 'es', app: 'Mai Docs', editor: 'procesador de textos', guide: 'G', context: 'C', title: 'Informe' });
		expect(s).toContain('Always answer in Spanish');
		expect(s).toContain('"Informe"');
	});
});

describe('markdown rendering', () => {
	test('escapes HTML and formats a small subset', () => {
		expect(mdToHtml('<img src=x onerror=alert(1)> **ok**')).toBe('<p>&lt;img src=x onerror=alert(1)&gt; <strong>ok</strong></p>');
		expect(mdToHtml('- a\n- `b<c>`\n\n1. x')).toBe('<ul><li>a</li><li><code>b&lt;c&gt;</code></li></ul><ol><li>x</li></ol>');
		expect(mdToHtml('```\n<b>\n```')).toBe('<pre><code>&lt;b&gt;</code></pre>');
		expect(mdToHtml('[link](javascript:alert(1))')).not.toContain('<a');
	});
});

describe('conversations', () => {
	beforeEach(async () => {
		const d = await db();
		for (const s of ['files', 'contents', 'aiChats'] as const) await d.clear(s);
	});
	test('newest first, at most MAX_CHATS per file, deleted with the file', async () => {
		const f = await createFile('doc', 'X', {});
		for (let i = 0; i < MAX_CHATS + 3; i++) await saveChat({ ...newChat(f.id), title: `c${i}`, updatedAt: 1000 + i });
		await saveChat({ ...newChat('other'), title: 'o' });
		const list = await listChats(f.id);
		expect(list.length).toBe(MAX_CHATS);
		expect(list[0].title).toBe(`c${MAX_CHATS + 2}`);
		await deleteForever(f.id);
		expect((await listChats(f.id)).length).toBe(0);
		expect((await listChats('other')).length).toBe(1);
		await deleteChats('other');
		expect((await listChats('other')).length).toBe(0);
	});
});

describe('document edit ops', () => {
	const schema = getSchema(schemaExtensions());
	const state = (md: string) => EditorState.create({ schema, doc: schema.nodeFromJSON(markdownToJSON(md)) });
	const md = (s: EditorState) => jsonToMarkdown(s.doc.toJSON()).trim();
	const selOf = (s: EditorState, text: string): DocSel => {
		const h = findText(s.doc, text)[0];
		return { ...h, text };
	};
	const SRC = '# Informe\n\nHola mundo cruel.\n\n## Datos\n\nUno.\n\nDos.\n\n## Fin\n\nAdiós.';

	test('replace the selection inline and insert at the end of a section, in one transaction', () => {
		const s = state(SRC);
		const sel = selOf(s, 'mundo cruel');
		const tr = s.tr;
		applyDocOp(tr, { name: 'replace_selection', args: { markdown: 'mundo **amable**' } }, sel, schema);
		applyDocOp(tr, { name: 'insert_markdown', args: { markdown: '- Tres', position: 'section_end', heading: 'Datos' } }, sel, schema);
		const out = md(s.apply(tr));
		expect(out).toContain('Hola mundo **amable**.');
		expect(out).toMatch(/Dos\.\n\n- Tres\n\n## Fin/);
	});
	test('replace text everywhere, rewrite a section, format the selection', () => {
		const s = state(SRC);
		const tr = s.tr;
		applyDocOp(tr, { name: 'replace_text', args: { find: 'o.', replace: 'o!', all: true } }, null, schema);
		applyDocOp(tr, { name: 'replace_section', args: { heading: 'datos', markdown: 'Nuevo cuerpo.' } }, null, schema);
		const s2 = s.apply(tr);
		expect(md(s2)).toBe('# Informe\n\nHola mundo cruel.\n\n## Datos\n\nNuevo cuerpo.\n\n## Fin\n\nAdiós.');
		const sel = selOf(s2, 'Nuevo cuerpo.');
		const tr2 = s2.tr;
		applyDocOp(tr2, { name: 'format_selection', args: { heading: 3, bold: true } }, sel, schema);
		expect(md(s2.apply(tr2))).toContain('### **Nuevo cuerpo.**');
	});
	test('invalid ops throw with a message for the model; a changed selection is found again', () => {
		const s = state(SRC);
		expect(() => applyDocOp(s.tr, { name: 'replace_section', args: { heading: 'Nada', markdown: 'x' } }, null, schema)).toThrow('Heading not found');
		expect(() => applyDocOp(s.tr, { name: 'replace_selection', args: { markdown: 'x' } }, null, schema)).toThrow('Nothing is selected');
		expect(() => applyDocOp(s.tr, { name: 'replace_text', args: { find: 'zzz', replace: 'x' } }, null, schema)).toThrow('Text not found');
		// The user typed before the selection after the proposal: the text is found again.
		const sel = selOf(s, 'Adiós');
		const moved = s.apply(s.tr.insert(1, schema.text('¡')));
		const tr = moved.tr;
		applyDocOp(tr, { name: 'replace_selection', args: { markdown: 'Chao' } }, sel, schema);
		expect(md(moved.apply(tr))).toContain('Chao.');
		expect(sectionOf(moved.doc, 'Fin')?.level).toBe(2);
		void TextSelection;
	});
});

describe('agent: clarifying questions (ask_user)', () => {
	const ask = (args: Record<string, unknown>, id?: string) => ({ functionCall: { name: 'ask_user', args, ...(id ? { id } : {}) } });
	test('options are normalized and validated', () => {
		expect(askSpec({ question: ' ¿En qué? ', options: [' Dinero', 'Porcentaje', 'Dinero', ''] })).toEqual({ question: '¿En qué?', options: ['Dinero', 'Porcentaje'] });
		expect(askSpec({ question: 'q', options: ['a', 'b'], multi: true })).toEqual({ question: 'q', options: ['a', 'b'], multi: true });
		expect(() => askSpec({ question: 'q', options: ['solo'] })).toThrow();
		expect(() => askSpec({ question: 'q', options: ['1', '2', '3', '4', '5', '6', '7'] })).toThrow();
		expect(() => askSpec({ question: '', options: ['a', 'b'] })).toThrow();
		expect(() => askSpec({ question: 'q', options: ['a', 'x'.repeat(81)] })).toThrow();
	});
	test('ask_user ends the turn without calling the model again; the answer goes back as its result', async () => {
		const reads: unknown[] = [];
		const tools: Tool[] = [{ decl: { name: 'get_doc', description: '' }, kind: 'read', run: () => (reads.push(1), 'DOC') }, ASK_TOOL];
		const first = fakeFetch([[{ text: 'Una duda.' }, ask({ question: '¿Porcentaje o dinero?', options: ['Porcentaje', 'Dinero'] }, 'c1')]]);
		const r = await runTurn({ key: 'K', model: 'm', history: [], user: 'diferencia', system: 'S', tools, fetchFn: first.fn });
		expect(first.calls.length).toBe(1);
		expect(r.ask).toEqual({ question: '¿Porcentaje o dinero?', options: ['Porcentaje', 'Dinero'] });
		expect(r.text).toBe('Una duda.');
		expect(r.history.map((c) => c.role)).toEqual(['user', 'model']);
		expect(pendingAsk(r.history)).toEqual({ id: 'c1', after: undefined });
		const second = fakeFetch([[{ text: 'Hecho en dinero.' }]]);
		const r2 = await runTurn({ key: 'K', model: 'm', history: r.history, user: 'Dinero', system: 'S', tools, fetchFn: second.fn });
		const sent = JSON.parse(String(second.calls[0].init.body)).contents;
		expect(sent.at(-1)).toEqual({ role: 'user', parts: [{ functionResponse: { name: 'ask_user', response: { answer: 'Dinero' }, id: 'c1' } }] });
		expect(r2.ask).toBeUndefined();
		expect(pendingAsk(r2.history)).toBeNull();
		// The first turn's history is not modified.
		expect(r.history.length).toBe(2);
	});
	test('other calls in the same step are answered; the answer joins their response turn', async () => {
		const tools: Tool[] = [{ decl: { name: 'get_doc', description: '' }, kind: 'read', run: () => 'DOC' }, ASK_TOOL];
		const first = fakeFetch([[{ functionCall: { name: 'get_doc', args: {} } }, ask({ question: 'q', options: ['a', 'b'], multi: true }), ask({ question: 'otra', options: ['x', 'y'] })]]);
		const r = await runTurn({ key: 'K', model: 'm', history: [], user: 'hola', system: 'S', tools, fetchFn: first.fn });
		expect(r.ask?.multi).toBe(true);
		expect(r.history.map((c) => c.role)).toEqual(['user', 'model', 'user']);
		const resp = r.history[2].parts.map((p) => [p.functionResponse?.name, Object.keys(p.functionResponse?.response ?? {})[0]]);
		expect(resp).toEqual([['get_doc', 'result'], ['ask_user', 'error']]);
		const second = fakeFetch([[{ text: 'ok' }]]);
		await runTurn({ key: 'K', model: 'm', history: r.history, user: 'a, b', system: 'S', tools, fetchFn: second.fn });
		const sent = JSON.parse(String(second.calls[0].init.body)).contents;
		expect(sent.length).toBe(3);
		expect(sent[2].parts.map((p: { functionResponse: { name: string } }) => p.functionResponse.name)).toEqual(['get_doc', 'ask_user', 'ask_user']);
		expect(sent[2].parts[2].functionResponse.response).toEqual({ answer: 'a, b' });
	});
	test('an invalid ask is an error for the model and the turn goes on', async () => {
		const first = fakeFetch([[ask({ question: 'q', options: ['solo'] })], [{ text: '¿En qué formato?' }]]);
		const r = await runTurn({ key: 'K', model: 'm', history: [], user: 'hola', system: 'S', tools: [ASK_TOOL], fetchFn: first.fn });
		expect(first.calls.length).toBe(2);
		expect(r.ask).toBeUndefined();
		expect(r.text).toBe('¿En qué formato?');
		expect(pendingAsk(r.history)).toBeNull();
	});
	test('trimming never starts at an answer', () => {
		const h = [
			{ role: 'user' as const, parts: [{ text: 'a' }] },
			{ role: 'model' as const, parts: [ask({ question: 'q', options: ['x', 'y'] })] },
			{ role: 'user' as const, parts: [{ functionResponse: { name: 'ask_user', response: { answer: 'x' } } }] },
			{ role: 'model' as const, parts: [{ text: 'b' }] }
		];
		expect(trimHistory(h, 2)).toEqual([]);
		expect(trimHistory(h, 4)).toBe(h);
	});
});

describe('assistant: attached images', () => {
	const img = { mimeType: 'image/jpeg', data: 'QUJD', w: 10, h: 10 };
	test('limits and sizes', () => {
		expect(fitSize(3000, 2000)).toEqual({ w: 1600, h: 1067 });
		expect(fitSize(800, 600)).toEqual({ w: 800, h: 600 });
		expect(fitSize(100, 5000)).toEqual({ w: 32, h: 1600 });
		expect(room(0, 2)).toBe(2);
		expect(room(3, 2)).toBe(1);
		expect(room(4, 1)).toBe(0);
		expect(isImageFile({ type: 'image/png' })).toBe(true);
		expect(isImageFile({ type: 'image/svg+xml' })).toBe(false);
		expect(isImageFile({ type: 'application/pdf' })).toBe(false);
		expect(imageParts([img])).toEqual([{ inlineData: { mimeType: 'image/jpeg', data: 'QUJD' } }]);
	});
	test('images go after the text of the message and stay in the history', async () => {
		const first = fakeFetch([[{ text: 'Veo una tabla.' }]]);
		const r = await runTurn({ key: 'K', model: 'm', history: [], user: 'pásala a celdas', images: imageParts([img]), system: 'S', tools: [], fetchFn: first.fn });
		const sent = JSON.parse(String(first.calls[0].init.body)).contents;
		expect(sent[0].parts).toEqual([{ text: 'pásala a celdas' }, { inlineData: { mimeType: 'image/jpeg', data: 'QUJD' } }]);
		const second = fakeFetch([[{ text: 'ok' }]]);
		await runTurn({ key: 'K', model: 'm', history: r.history, user: 'otra cosa', system: 'S', tools: [], fetchFn: second.fn });
		expect(JSON.stringify(JSON.parse(String(second.calls[0].init.body)).contents[0])).toContain('inlineData');
	});
	test('images sent as the answer to a question travel with its result', async () => {
		const first = fakeFetch([[{ functionCall: { name: 'ask_user', args: { question: 'q', options: ['a', 'b'] } } }]]);
		const r = await runTurn({ key: 'K', model: 'm', history: [], user: 'hola', system: 'S', tools: [ASK_TOOL], fetchFn: first.fn });
		const second = fakeFetch([[{ text: 'ok' }]]);
		await runTurn({ key: 'K', model: 'm', history: r.history, user: 'esta', images: imageParts([img]), system: 'S', tools: [ASK_TOOL], fetchFn: second.fn });
		const last = JSON.parse(String(second.calls[0].init.body)).contents.at(-1);
		expect(last.parts.map((p: Record<string, unknown>) => Object.keys(p)[0])).toEqual(['functionResponse', 'inlineData']);
	});
});
