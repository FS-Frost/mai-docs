// Automatic format of formula results (like Google Sheets) and function suggestions while typing a reference.
import { describe, expect, test } from 'bun:test';
import { inferFmt, isRealFmt, refRange, type RangeRef } from '../src/lib/sheets/autofmt.ts';
import { parse } from '../src/lib/sheets/formula/parse.ts';
import { suggest } from '../src/lib/sheets/formula/assist.ts';

const CUR = '"$"#,##0.00';
const PCT = '0.00%';
const DATE = 'dd/mm/yyyy';

/** Sheet: B2:B5 currency, C2 percent, D2:D3 dates, A1 text header (no format). */
function fmtAt(r: number, c: number): string | undefined {
	if (c === 1 && r >= 1 && r <= 4) return CUR;
	if (c === 2 && r === 1) return PCT;
	if (c === 3 && (r === 1 || r === 2)) return DATE;
	return undefined;
}
const fmtIn = (g: RangeRef) => {
	for (let r = g.r1; r <= Math.min(g.r2, 20); r++) for (let c = g.c1; c <= Math.min(g.c2, 10); c++) if (fmtAt(r, c)) return fmtAt(r, c);
	return undefined;
};
const inf = (f: string) => inferFmt(parse(f), fmtIn);

describe('automatic format of formula results', () => {
	test('keep the unit: references, + −, SUM/AVERAGE/MIN/MAX, ROUND, lookups, IF', () => {
		expect(inf('B2')).toBe(CUR);
		expect(inf('SUM(B2:B5)')).toBe(CUR);
		expect(inf('SUM(B:B)')).toBe(CUR);
		expect(inf('SUM(2:2)')).toBe(CUR);
		expect(inf('AVERAGE(A1:A3,B2:B5)')).toBe(CUR);
		expect(inf('B2+B3')).toBe(CUR);
		expect(inf('-B2')).toBe(CUR);
		expect(inf('(B2-B3)')).toBe(CUR);
		expect(inf('B2*2')).toBe(CUR);
		expect(inf('B2/12')).toBe(CUR);
		expect(inf('1.21*B2')).toBe(CUR);
		expect(inf('ROUND(B2,0)')).toBe(CUR);
		expect(inf('MAX(C2)')).toBe(PCT);
		expect(inf('IF(A1>0,B2,0)')).toBe(CUR);
		expect(inf('IFERROR(VLOOKUP(1,A1:B5,2,FALSE),0)')).toBe(CUR);
		expect(inf('INDEX(B2:B5,2)')).toBe(CUR);
		expect(inf('SUMIF(A1:A5,">0",B1:B5)')).toBe(CUR);
		// Spanish / dotted names stored that way resolve too.
		expect(inf('SUMA(B2:B5)')).toBe(CUR);
		// The first reference with a format wins (mixed units).
		expect(inf('C2+B2')).toBe(PCT);
	});
	test('never: COUNT, × ÷ between cells, text, date parts, date − date', () => {
		expect(inf('COUNT(B2:B5)')).toBeUndefined();
		expect(inf('COUNTA(B2:B5)')).toBeUndefined();
		expect(inf('B2*B3')).toBeUndefined();
		expect(inf('B2/B3')).toBeUndefined();
		expect(inf('B2&"x"')).toBeUndefined();
		expect(inf('YEAR(D2)')).toBeUndefined();
		expect(inf('LEN(B2)')).toBeUndefined();
		expect(inf('D3-D2')).toBeUndefined();
		expect(inf('D2+7')).toBe(DATE);
		expect(inf('A1')).toBeUndefined();
		expect(inf('B2%')).toBeUndefined();
		expect(inf('42')).toBeUndefined();
	});
	test('whole rows and columns become full-width ranges', () => {
		const col = refRange(parse('B:D') as never);
		expect([col.c1, col.c2, col.r1, col.wholeCols]).toEqual([1, 3, 0, true]);
		const row = refRange(parse('2:5') as never);
		expect([row.r1, row.r2, row.c1, row.wholeRows]).toEqual([1, 4, 0, true]);
	});
	test('General and text formats are not inherited', () => {
		expect(isRealFmt('General')).toBe(false);
		expect(isRealFmt('@')).toBe(false);
		expect(isRealFmt(undefined)).toBe(false);
		expect(isRealFmt(CUR)).toBe(true);
	});
});

describe('function suggestions while typing a reference', () => {
	const fns = ['BASE', 'SUM', 'LOG10', 'LOG'];
	const at = (t: string) => suggest(t, t.length, 'en', null, fns, ['Budget'])?.items.map((i) => i.label) ?? [];
	test('no suggestions right after ":" (=SUM(B:B + Enter gave B:BASE())', () => {
		expect(at('=SUM(B:B')).toEqual([]);
		expect(at('=SUM(A1:B')).toEqual([]);
		expect(at('=SUM(B')).toContain('BASE');
	});
	test('a typed cell reference only suggests function names with digits that continue it', () => {
		expect(at('=B2')).toEqual([]);
		expect(at('=SUM(AB10')).toEqual([]);
		expect(at('=LOG1')).toEqual(['LOG10']);
	});
});

describe('xlsx export writes the automatic format', () => {
	test('a formula cell without its own format gets the inherited one; its own format wins', async () => {
		const { writeXlsx, readXlsx } = await import('../src/lib/sheets/io/xlsx.ts');
		const { book } = await import('./helpers.ts');
		const b = book({ Sheet1: { B2: 10, B3: 20, B6: '=SUM(B2:B3)', B7: '=COUNT(B2:B3)' } });
		const auto = (_s: unknown, r: number, c: number) => (r === 5 && c === 1 ? CUR : undefined);
		const bytes = await writeXlsx(b.wb, undefined, undefined, auto);
		const { content } = await readXlsx(bytes, (n) => `S${n}`);
		const cells = new Map(content.sheets[0].cells);
		const fmt = (ref: string) => {
			const s = cells.get(ref)?.s;
			return s === undefined ? undefined : content.styles[s]?.numFmt;
		};
		expect(fmt('5:1')).toBe(CUR);
		expect(fmt('6:1')).toBeUndefined();
	});
});
