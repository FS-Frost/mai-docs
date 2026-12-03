// Block 1 tools: find & replace, data cleanup, hidden rows/columns (ops + xlsx round trip).
import { describe, expect, test } from 'bun:test';
import { cellKey } from '../src/lib/sheets/addr.ts';
import { detectSeparator, duplicateRows, splitText, trimSpaces } from '../src/lib/sheets/cleanup.ts';
import { findMatches, replacementInput, replaceText, type CellText, type FindOpts } from '../src/lib/sheets/find.ts';
import { applyFilter } from '../src/lib/sheets/filter.ts';
import { readXlsx, writeXlsx } from '../src/lib/sheets/io/xlsx.ts';
import { fromContent, newSheet, newWorkbook, sheetFromJSON, sheetToJSON, type Cell } from '../src/lib/sheets/model.ts';
import { insertOrDelete } from '../src/lib/sheets/ops.ts';

const opts = (o: Partial<FindOpts>): FindOpts => ({ query: '', matchCase: false, wholeCell: false, inFormulas: false, allSheets: false, ...o });

describe('find & replace', () => {
	const wb = newWorkbook('Uno');
	const b = newSheet('Dos');
	wb.sheets.push(b);
	const a = wb.sheets[0];
	a.cells.set(cellKey(0, 0), { v: 'Norte' });
	a.cells.set(cellKey(1, 0), { v: 'norte y sur' });
	a.cells.set(cellKey(2, 0), { f: 'CONCAT("Nor","te")', v: 'Norte' });
	b.cells.set(cellKey(0, 1), { v: 'Norte' });
	const txt: CellText = {
		shown: (sid, r, c) => {
			const v = wb.sheets.find((s) => s.id === sid)!.cells.get(cellKey(r, c))?.v;
			return v == null ? '' : String(v);
		},
		input: (cell: Cell) => (cell.f ? `=${cell.f}` : String(cell.v ?? ''))
	};

	test('matches displayed values, active sheet first, optionally all sheets', () => {
		expect(findMatches(wb, a.id, opts({ query: 'norte' }), txt).map((m) => [m.r, m.c])).toEqual([[0, 0], [1, 0], [2, 0]]);
		expect(findMatches(wb, a.id, opts({ query: 'norte', matchCase: true }), txt).length).toBe(1);
		expect(findMatches(wb, a.id, opts({ query: 'norte', wholeCell: true }), txt).length).toBe(2);
		expect(findMatches(wb, b.id, opts({ query: 'Norte', allSheets: true, matchCase: true }), txt).map((m) => m.sheetId)).toEqual([b.id, a.id, a.id]);
	});

	test('replace never rewrites formulas unless searching within them', () => {
		const formula = a.cells.get(cellKey(2, 0))!;
		expect(replacementInput(formula, opts({ query: 'Norte' }), 'Sur', txt)).toBeNull();
		expect(replacementInput(formula, opts({ query: 'Nor', inFormulas: true }), 'Sud', txt)).toBe('=CONCAT("Sud","te")');
		expect(replacementInput(a.cells.get(cellKey(1, 0)), opts({ query: 'NORTE' }), 'Sur', txt)).toBe('Sur y sur');
		expect(replaceText('a.b.c', opts({ query: '.' }), '-')).toBe('a-b-c');
		expect(replaceText('Norte', opts({ query: 'norte', wholeCell: true }), 'Sur')).toBe('Sur');
	});
});

describe('data cleanup', () => {
	test('duplicates: text case-insensitive, numbers by value, first occurrence stays', () => {
		expect(duplicateRows([['Ana', 1], ['ana', 1], ['Ana', 2], ['ANA', 1], ['Bea', 1]])).toEqual([1, 3]);
		expect(duplicateRows([[1], [1.0], ['1']])).toEqual([1]);
	});

	test('split and trim', () => {
		expect(detectSeparator(['a, b, c', 'd, e'])).toBe(',');
		expect(detectSeparator(['a;b', 'c;d'])).toBe(';');
		expect(splitText('a, b, c', ',')).toEqual(['a', 'b', 'c']);
		expect(splitText('sin separador', ',')).toEqual(['sin separador']);
		expect(trimSpaces('  hola    mundo  ')).toBe('hola mundo');
	});
});

describe('hidden rows and columns', () => {
	test('persist in JSON, merge with the filter, and shift on insert/delete', () => {
		const wb = newWorkbook('H');
		const s = wb.sheets[0];
		s.hiddenRows.add(2);
		s.hiddenCols.add(1).add(4);
		const back = sheetFromJSON(sheetToJSON(s));
		expect([...back.hiddenRows]).toEqual([2]);
		expect([...back.hiddenCols]).toEqual([1, 4]);
		// Filter hides row 5 too: both count as not shown; the filter count excludes user-hidden rows.
		s.cells.set(cellKey(0, 0), { v: 'x' });
		for (let r = 1; r <= 5; r++) s.cells.set(cellKey(r, 0), { v: r === 5 ? 'b' : 'a' });
		s.filter = { range: { r1: 0, c1: 0, r2: 5, c2: 0 }, criteria: { 0: { values: ['a'] } } };
		applyFilter(s, (r, c) => String(s.cells.get(cellKey(r, c))?.v ?? ''));
		expect([...s.hidden].sort()).toEqual([2, 5]);
		expect(s.filterHidden).toBe(1);
		insertOrDelete(wb, s.id, 'col', 0, 1, 'insert');
		expect([...s.hiddenCols].sort()).toEqual([2, 5]);
		insertOrDelete(wb, s.id, 'row', 2, 1, 'delete');
		expect([...s.hiddenRows]).toEqual([]);
	});

	test('round trip through .xlsx', async () => {
		const wb = newWorkbook('H');
		const s = wb.sheets[0];
		s.cells.set(cellKey(0, 0), { v: 1 });
		s.hiddenCols.add(1);
		s.hiddenRows.add(3);
		const bytes = await writeXlsx(wb);
		const { content } = await readXlsx(bytes, (n) => `S${n}`, async () => 'x');
		const back = fromContent(content).sheets[0];
		expect([...back.hiddenCols]).toEqual([1]);
		expect([...back.hiddenRows]).toEqual([3]);
	});
});
