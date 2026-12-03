// Print layout: used range, hidden rows/columns, merges as spans, repeated frozen rows, fit scale.
import { describe, expect, test } from 'bun:test';
import { cellKey } from '../src/lib/sheets/addr.ts';
import { newWorkbook } from '../src/lib/sheets/model.ts';
import { pageArea, planPrint, type PrintOptions } from '../src/lib/sheets/print.ts';

const opts = (o: Partial<PrintOptions> = {}): PrintOptions => ({ scope: 'sheet', paper: 'A4', landscape: false, fit: 'width', gridlines: false, repeatFrozen: true, margins: 'normal', ...o });

describe('print plan', () => {
	const wb = newWorkbook('S');
	const s = wb.sheets[0];
	for (let r = 0; r < 30; r++) for (let c = 0; c < 8; c++) s.cells.set(cellKey(r, c), { v: r * 10 + c });
	s.freeze = { rows: 1, cols: 0 };
	s.merges = [{ r1: 0, c1: 0, r2: 0, c2: 1 }];
	s.hiddenCols.add(3);
	s.hidden.add(5);

	test('used range without hidden rows/columns; merge spans; frozen header', () => {
		const p = planPrint(s, opts())!;
		expect(p.cols).toEqual([0, 1, 2, 4, 5, 6, 7]);
		expect(p.rows.length).toBe(29);
		expect(p.cells[0][0]).toEqual({ r: 0, c: 0, colspan: 2, rowspan: 1 });
		expect(p.cells[0].map((x) => x.c)).toEqual([0, 2, 4, 5, 6, 7]);
		expect(p.head).toBe(1);
		expect(planPrint(s, opts({ repeatFrozen: false }))!.head).toBe(0);
	});

	test('fit to width shrinks only when needed; fit to page uses the height too', () => {
		const area = pageArea(opts());
		const wide = planPrint(s, opts({ fit: 'width' }))!;
		expect(wide.scale).toBeCloseTo(Math.min(1, area.w / (7 * 100)), 5);
		expect(planPrint(s, opts({ fit: 'actual' }))!.scale).toBe(1);
		expect(planPrint(s, opts({ fit: 'page' }))!.scale).toBeLessThanOrEqual(wide.scale);
		expect(pageArea(opts({ landscape: true })).w).toBeGreaterThan(area.w);
	});

	test('a selection range and an empty sheet', () => {
		expect(planPrint(s, opts(), { r1: 2, c1: 2, r2: 3, c2: 4 })!.cols).toEqual([2, 4]);
		expect(planPrint(newWorkbook('E').sheets[0], opts())).toBeNull();
	});
});
