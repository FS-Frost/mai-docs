import { describe, expect, test } from 'bun:test';
import { applyMention, filterItems, headerItems, mentionAt, quoteSheet, refFor } from '../src/lib/ai/chat-refs.ts';
import { highlightFormula } from '../src/lib/sheets/formula/highlight.ts';
import { placeAt } from '../src/lib/client/place.ts';

describe('assistant chat: "@" mentions', () => {
	test('found right before the caret, after a space or at the start', () => {
		expect(mentionAt('@', 1)).toEqual({ from: 0, to: 1, query: '' });
		expect(mentionAt('suma @pre', 9)).toEqual({ from: 5, to: 9, query: 'pre' });
		expect(mentionAt('suma (@B', 8)).toEqual({ from: 6, to: 8, query: 'B' });
		expect(mentionAt('mail a@b.com', 12)).toBeNull();
		expect(mentionAt('@pre fin', 8)).toBeNull();
		expect(mentionAt('@pre fin', 4)).toEqual({ from: 0, to: 4, query: 'pre' });
	});
	test('a choice replaces the mention and adds a space when needed', () => {
		const m = mentionAt('suma @pre', 9)!;
		expect(applyMention('suma @pre', m, 'B2:B20')).toEqual({ text: 'suma B2:B20 ', caret: 12 });
		const m2 = mentionAt('suma @ y más', 6)!;
		expect(applyMention('suma @ y más', m2, 'C3')).toEqual({ text: 'suma C3 y más', caret: 7 });
	});
});

describe('assistant chat: reference suggestions', () => {
	const grid: Record<string, string> = { '0,0': 'Producto', '0,1': 'Precio', '0,2': 'Notas', '1,0': 'Pan', '1,1': '2', '2,0': 'Leche', '2,1': '1,5', '4,0': 'Café', '0,3': '' };
	const text = (r: number, c: number) => grid[`${r},${c}`] ?? '';
	test('headers point to the data under them; columns without data are left out', () => {
		const items = headerItems({ r1: 0, c1: 0, r2: 4, c2: 3 }, text);
		expect(items.map((i) => [i.label, i.insert])).toEqual([
			['Producto', 'A2:A5'],
			['Precio', 'B2:B3']
		]);
		expect(headerItems(null, text)).toEqual([]);
	});
	test('filter: accent-insensitive, prefix matches first, label or reference', () => {
		const items = [
			{ kind: 'selection' as const, label: 'Selección actual', detail: 'C3', insert: 'C3' },
			{ kind: 'header' as const, label: 'Precio unitario', detail: 'Columna · B2:B9', insert: 'B2:B9' },
			{ kind: 'header' as const, label: 'Categoría', detail: 'Columna · A2:A9', insert: 'A2:A9' },
			{ kind: 'sheet' as const, label: 'Ventas', detail: 'Hoja', insert: 'Ventas' }
		];
		expect(filterItems(items, '').length).toBe(4);
		expect(filterItems(items, 'cat').map((i) => i.label)).toEqual(['Categoría']);
		expect(filterItems(items, 'seleccion').map((i) => i.label)).toEqual(['Selección actual']);
		expect(filterItems(items, 'unit').map((i) => i.label)).toEqual(['Precio unitario']);
		expect(filterItems(items, 'zzz')).toEqual([]);
	});
	test('picked ranges: prefixed and quoted only on another sheet', () => {
		expect(refFor({ r1: 1, c1: 1, r2: 1, c2: 1 }, 'Hoja1', 'Hoja1')).toBe('B2');
		expect(refFor({ r1: 0, c1: 0, r2: 4, c2: 2 }, 'Hoja2', 'Hoja1')).toBe('Hoja2!A1:C5');
		expect(refFor({ r1: 0, c1: 0, r2: 0, c2: 0 }, 'Mis datos', 'Hoja1')).toBe("'Mis datos'!A1");
		expect(quoteSheet('Q1')).toBe("'Q1'");
	});
});

describe('assistant chat: references colored in free text', () => {
	const refsOf = (s: string) => highlightFormula(s, true).refs.map((r) => s.slice(r.from, r.to));
	test('upper-case cells and ranges, with or without a sheet', () => {
		expect(refsOf('Suma B2:B20 y deja el total en @C3')).toEqual(['B2:B20', 'C3']);
		expect(refsOf("Copia Hoja2!A1 a 'Mis datos'!B2:C4")).toEqual(['Hoja2!A1', "'Mis datos'!B2:C4"]);
	});
	test('not references: lower case, times, glued words; apostrophes and quotes do not hide them', () => {
		expect(refsOf('el mp3 a las 10:30 en B2X')).toEqual([]);
		expect(refsOf("it's B2 and don't A1")).toEqual(['B2', 'A1']);
		expect(refsOf('"B2" vale')).toEqual(['B2']);
	});
	test('formulas are unchanged', () => {
		expect(highlightFormula('=SUM(a1:b2, "C3")').refs.map((r) => r.key)).toEqual(['!A1:B2']);
		expect(highlightFormula('B2', false).refs).toEqual([]);
	});
	test('a repeated reference keeps its color', () => {
		const r = highlightFormula('B2 más C3 menos B2', true).refs;
		expect(r[0].color).toBe(r[2].color);
		expect(r[0].color).not.toBe(r[1].color);
	});
});

describe('floating panels stay on screen', () => {
	test('below / right when it fits, flipped up or left otherwise, pinned when taller than the screen', () => {
		expect(placeAt(100, 100, 200, 300, 1366, 900)).toEqual({ left: 100, top: 100 });
		expect(placeAt(100, 800, 200, 600, 1366, 900)).toEqual({ left: 100, top: 200 });
		expect(placeAt(1300, 100, 200, 300, 1366, 900)).toEqual({ left: 1100, top: 100 });
		expect(placeAt(100, 700, 200, 1200, 1366, 900)).toEqual({ left: 100, top: 8 });
	});
});
