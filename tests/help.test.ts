// Contextual help: every section has topics (accordion) in both languages with the same shape, the assistant topic
// in every editor with the assistant, shortcuts last, and search keeps the matching topics.
import { describe, expect, test } from 'bun:test';
import en from '../src/lib/i18n/en.ts';
import es from '../src/lib/i18n/es.ts';
import { allShortcuts, allTasks, filterHelp, helpContent, HELP_SECTIONS, isHelpKey, openTopic } from '../src/lib/help/content.ts';

describe('help content', () => {
	test('every section has topics with text, the same shape in both languages, shortcuts last', () => {
		for (const s of HELP_SECTIONS) {
			const a = helpContent(en, s);
			const b = helpContent(es, s);
			expect(a.topics.length, s).toBeGreaterThan(2);
			expect(b.topics.map((t) => [t.id, t.tasks.length, t.shortcuts.length]), s).toEqual(a.topics.map((t) => [t.id, t.tasks.length, t.shortcuts.length]));
			expect(a.topics.at(-1)!.id, s).toBe('keys');
			expect(a.topics.at(-1)!.title).toBe(en.help.shortcuts);
			expect(allShortcuts(a).length, s).toBeGreaterThan(3);
			for (const t of [...a.topics, ...b.topics]) {
				expect(t.title.trim(), s).toBeTruthy();
				expect(t.tasks.length + t.shortcuts.length, `${s}: ${t.title} is empty`).toBeGreaterThan(0);
			}
			for (const x of [...allTasks(a), ...allTasks(b)]) expect(x.title.trim() && x.how.trim(), `${s}: ${x.title}`).toBeTruthy();
			for (const r of [...allShortcuts(a), ...allShortcuts(b)]) expect(r.keys.trim() && r.text?.trim(), `${s}: ${r.keys}`).toBeTruthy();
			expect(new Set(allTasks(a).map((x) => x.title)).size, `${s}: repeated titles`).toBe(allTasks(a).length);
		}
	});
	test('editors with the assistant have its topic; PDF has translate with AI', () => {
		for (const s of ['docs', 'sheets', 'slides', 'md'] as const) {
			const ai = helpContent(es, s).topics.find((t) => t.title === 'Asistente IA');
			expect(ai, s).toBeDefined();
			const titles = ai!.tasks.map((t) => t.title);
			for (const want of ['Abrir el asistente', 'Aceptar o rechazar cambios', 'Adjuntar imágenes', 'Cuando el asistente pregunta', 'Privacidad']) expect(titles, s).toContain(want);
		}
		expect(helpContent(es, 'sheets').topics.find((t) => t.title === 'Asistente IA')!.tasks.map((t) => t.title)).toContain('Nombrar celdas en el chat del asistente');
		expect(helpContent(es, 'pdf').topics.map((t) => t.title)).toContain('Traducir con IA');
		expect(helpContent(es, 'general').topics.find((t) => t.title === 'Asistente IA')!.tasks.map((t) => t.title)).toContain('Usar el asistente IA');
		// The quick actions listed are the panel's own labels.
		expect(helpContent(es, 'sheets').topics.find((t) => t.title === 'Asistente IA')!.tasks.find((t) => t.title === 'Acciones rápidas')!.how).toContain('«Explicar selección»');
	});
	test('search ignores accents and case, needs every word, keeps only topics with matches', () => {
		const c = helpContent(es, 'docs');
		const r = filterHelp(c, 'TABLA');
		expect(allTasks(r).some((x) => x.title === 'Insertar una tabla')).toBe(true);
		expect(allTasks(filterHelp(c, 'indice')).map((x) => x.title)).toContain('Índice');
		expect(filterHelp(c, 'tabla zzzz').topics).toEqual([]);
		expect(filterHelp(c, '  ')).toBe(c);
		// "imagen" appears in several topics: all of them stay.
		expect(filterHelp(c, 'imagen').topics.length).toBeGreaterThan(1);
		// A topic title match keeps the whole topic.
		const ins = c.topics.find((t) => t.title === 'Insertar')!;
		expect(filterHelp(c, 'insertar').topics.find((t) => t.id === ins.id)!.tasks.length).toBe(ins.tasks.length);
	});
	test('open topic: remembered if it exists, first the first time, none if the user closed them all', () => {
		const c = helpContent(es, 'sheets');
		expect(openTopic(c, undefined)).toBe('0');
		expect(openTopic(c, '1')).toBe('1');
		expect(openTopic(c, 'keys')).toBe('keys');
		expect(openTopic(c, '99')).toBe('0');
		expect(openTopic(c, null)).toBeNull();
	});
	test('the editors list Ctrl+/ to open the help', () => {
		for (const s of ['docs', 'sheets', 'slides', 'pdf'] as const) expect(allShortcuts(helpContent(en, s))[0].keys).toBe('Ctrl+/');
	});
	test('Ctrl+/ by key, never the Slash code (it is "-" on Spanish keyboards)', () => {
		const ev = (o: Partial<KeyboardEvent>) => ({ ctrlKey: false, metaKey: false, altKey: false, key: '', ...o }) as KeyboardEvent;
		expect(isHelpKey(ev({ ctrlKey: true, key: '/' }))).toBe(true);
		expect(isHelpKey(ev({ metaKey: true, key: '/' }))).toBe(true);
		expect(isHelpKey(ev({ ctrlKey: true, key: '-' }))).toBe(false);
		expect(isHelpKey(ev({ key: '/' }))).toBe(false);
		expect(isHelpKey(ev({ ctrlKey: true, altKey: true, key: '/' }))).toBe(false);
	});
});
