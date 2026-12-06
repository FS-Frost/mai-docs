// Formula typing help: colored references, suggestions, help card and the function docs.
import { describe, expect, test } from 'bun:test';
import { highlightFormula, REF_COLORS } from '../src/lib/sheets/formula/highlight.ts';
import { applySuggestion, argIndex, callHelp, suggest } from '../src/lib/sheets/formula/assist.ts';
import { loadDocs } from '../src/lib/sheets/formula/docs/index.ts';
import { FUNCTION_NAMES, isKnownFunction } from '../src/lib/sheets/formula/functions.ts';
import { fromCanonical } from '../src/lib/sheets/formula/locale.ts';
import { tryParse } from '../src/lib/sheets/formula/parse.ts';

const docs = await loadDocs();

describe('colored references', () => {
	test('each distinct reference gets a color, repeated ones keep it', () => {
		const { segs, refs } = highlightFormula('=E2-D2+e2*SUM($A$1:B3)');
		expect(refs.map((r) => [r.key, r.color])).toEqual([
			['!E2', REF_COLORS[0]],
			['!D2', REF_COLORS[1]],
			['!E2', REF_COLORS[0]],
			['!A1:B3', REF_COLORS[2]]
		]);
		expect(segs.map((s) => s.text).join('')).toBe('=E2-D2+e2*SUM($A$1:B3)');
		expect(refs[3].range).toEqual({ r1: 0, c1: 0, r2: 2, c2: 1 });
	});
	test('sheet references, whole columns and rows; strings and function names are not references', () => {
		const { refs } = highlightFormula(`=SUMA('Mi hoja'!A:A;Hoja2!3:5;"B2";LOG10(C1);A1B)`);
		expect(refs.map((r) => [r.sheet ?? '', r.key])).toEqual([
			['Mi hoja', 'mi hoja!A:A'],
			['Hoja2', 'hoja2!3:5'],
			['', '!C1']
		]);
	});
	test('not a formula: one plain segment', () => {
		expect(highlightFormula('A1+B1')).toEqual({ segs: [{ text: 'A1+B1' }], refs: [] });
	});
});

describe('suggestions', () => {
	const names = FUNCTION_NAMES;
	test('functions starting with, then containing, the typed word, with their summary', () => {
		const r = suggest('=BUS', 4, 'es', docs, names, [])!;
		expect(r.items.slice(0, 4).map((s) => s.label)).toEqual(['BUSCAR', 'BUSCARH', 'BUSCARV', 'BUSCARX']);
		expect(r.items[2].summary).toContain('primera columna');
		const en = suggest('=lookup', 7, 'en', docs, names, [])!;
		expect(en.items[0].label).toBe('LOOKUP');
		expect(en.items.map((s) => s.label)).toContain('VLOOKUP');
		// Dotted Excel names, in the UI language.
		expect(suggest('=STDEV.', 7, 'en', docs, names, [])!.items.map((s) => s.label)).toContain('STDEV.S');
		expect(suggest('=DESVEST', 8, 'es', docs, names, [])!.items.map((s) => s.label)).toContain('DESVEST.M');
	});
	test('sheet names, quoted when needed; accepting replaces the word', () => {
		const r = suggest('=SUMA(Ve', 8, 'es', docs, names, ['Ventas 2024', 'Hoja1'])!;
		expect(r.items[0]).toMatchObject({ kind: 'sheet', insert: "'Ventas 2024'!" });
		expect(applySuggestion('=SUMA(Ve', r, r.items[0])).toEqual({ text: "=SUMA('Ventas 2024'!", caret: 20 });
		const f = suggest('=SU', 3, 'es', docs, names, [])!;
		expect(applySuggestion('=SU', f, f.items[0]).text).toBe(`=${f.items[0].label}(`);
	});
	test('no suggestions inside strings, after a cell reference or for an exact name', () => {
		expect(suggest('="BUS', 5, 'es', docs, names, [])).toBeNull();
		expect(suggest('=A1', 3, 'en', docs, names, [])).toBeNull();
		expect(suggest('=SUMA', 5, 'es', docs, names, [])?.items.length).toBeGreaterThan(1);
		expect(suggest('=XLOOKUP', 8, 'en', docs, names, [])).toBeNull();
	});
});

describe('help card', () => {
	test('function around the caret, current argument, in the UI language', () => {
		const h = callHelp('=BUSCARV(A2;', 12, 'es', docs, isKnownFunction)!;
		expect(h.name).toBe('BUSCARV');
		expect(h.args.map((a) => a[1])).toEqual(['valor_buscado', 'rango', 'índice', 'está_ordenado']);
		expect(h.current).toBe(1);
		const en = callHelp('=IF(A1>0,"yes",', 15, 'en', docs, isKnownFunction)!;
		expect(en.args[en.current][0]).toBe('value_if_false');
		// Nested: the innermost call wins.
		expect(callHelp('=SUM(ROUND(A1,', 14, 'en', docs, isKnownFunction)!.name).toBe('ROUND');
	});
	test('repeatable arguments cycle through their group', () => {
		const sumifs = docs.get('SUMIFS')!.doc[3];
		expect([0, 1, 2, 3, 4, 5, 6].map((n) => argIndex(sumifs, n))).toEqual([0, 1, 2, 3, 4, 3, 4]);
		const sum = docs.get('SUM')!.doc[3];
		expect(argIndex(sum, 7)).toBe(1);
	});
});

describe('function docs', () => {
	test('every function the engine knows is documented, in English and Spanish', () => {
		expect([...docs.keys()].sort()).toEqual([...FUNCTION_NAMES].sort());
		for (const { name, doc } of docs.values()) {
			expect(doc[0] && doc[1], name).toBeTruthy();
			for (const a of doc[3]) expect(a.slice(0, 4).every(Boolean), `${name} ${a[0]}`).toBe(true);
		}
	});
	test('every example is a valid formula in both languages', () => {
		for (const { name, doc } of docs.values()) {
			expect(tryParse(doc[2]), `${name}: ${doc[2]}`).not.toBeNull();
			expect(fromCanonical(doc[2], 'es').length, name).toBeGreaterThan(0);
		}
	});
});
