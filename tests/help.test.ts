// Contextual help: every section has content in both languages, the same number of entries, and search works.
import { describe, expect, test } from 'bun:test';
import en from '../src/lib/i18n/en.ts';
import es from '../src/lib/i18n/es.ts';
import { filterHelp, helpContent, HELP_SECTIONS, isHelpKey } from '../src/lib/help/content.ts';

describe('help content', () => {
	test('every section has tasks and shortcuts, with text, in both languages', () => {
		for (const s of HELP_SECTIONS) {
			const a = helpContent(en, s);
			const b = helpContent(es, s);
			expect(a.tasks.length, s).toBeGreaterThan(4);
			expect(a.shortcuts.length, s).toBeGreaterThan(3);
			expect(b.tasks.length, s).toBe(a.tasks.length);
			expect(b.shortcuts.length, s).toBe(a.shortcuts.length);
			for (const x of [...a.tasks, ...b.tasks]) expect(x.title.trim() && x.how.trim(), `${s}: ${x.title}`).toBeTruthy();
			for (const r of [...a.shortcuts, ...b.shortcuts]) expect(r.keys.trim() && r.text?.trim(), `${s}: ${r.keys}`).toBeTruthy();
			expect(new Set(a.tasks.map((x) => x.title)).size, `${s}: repeated titles`).toBe(a.tasks.length);
		}
	});
	test('search ignores accents and case and needs every word', () => {
		const c = helpContent(es, 'docs');
		const r = filterHelp(c, 'TABLA');
		expect(r.tasks.some((x) => x.title === 'Insertar una tabla')).toBe(true);
		expect(filterHelp(c, 'indice').tasks.map((x) => x.title)).toContain('Índice');
		expect(filterHelp(c, 'tabla zzzz').tasks).toEqual([]);
		expect(filterHelp(c, '  ')).toBe(c);
	});
	test('the editors list Ctrl+/ to open the help', () => {
		for (const s of ['docs', 'sheets', 'slides', 'pdf'] as const) expect(helpContent(en, s).shortcuts[0].keys).toBe('Ctrl+/');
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
