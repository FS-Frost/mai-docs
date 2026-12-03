// Print layout of a sheet (pure): which rows/columns, merged spans, repeated frozen rows and the fit scale.
// The page itself is rendered as HTML tables (SheetPrint.svelte) and printed with the browser (Save as PDF).
import type { Range } from './addr.ts';
import { DEFAULT_COL_W, DEFAULT_ROW_H, usedRange, type Sheet } from './model.ts';

export type PaperSize = 'A4' | 'Letter' | 'Legal';
export type PrintScope = 'sheet' | 'selection' | 'workbook';
export type PrintFit = 'actual' | 'width' | 'page';
export type PrintMargins = 'normal' | 'narrow' | 'wide';
export type PrintOptions = { scope: PrintScope; paper: PaperSize; landscape: boolean; fit: PrintFit; gridlines: boolean; repeatFrozen: boolean; margins: PrintMargins };

export const PAPER_MM: Record<PaperSize, [number, number]> = { A4: [210, 297], Letter: [215.9, 279.4], Legal: [215.9, 355.6] };
export const MARGIN_MM: Record<PrintMargins, number> = { normal: 19, narrow: 6, wide: 25 };
const MM_PX = 96 / 25.4;

export type PrintCell = { r: number; c: number; colspan: number; rowspan: number };
export type PrintPlan = { range: Range; cols: number[]; widths: number[]; rows: number[]; heights: number[]; cells: PrintCell[][]; head: number; scale: number };

/** Printable area of the page in px. */
export function pageArea(o: Pick<PrintOptions, 'paper' | 'landscape' | 'margins'>) {
	const [w, h] = PAPER_MM[o.paper];
	const m = MARGIN_MM[o.margins] * 2;
	const [pw, ph] = o.landscape ? [h, w] : [w, h];
	return { w: (pw - m) * MM_PX, h: (ph - m) * MM_PX };
}

/**
 * Layout of `range` (default: the used range, styles included) in `s`. Hidden rows/columns are left out; merges
 * become spans (clipped to the visible cells); `head` = frozen rows repeated on every page.
 */
export function planPrint(s: Sheet, o: PrintOptions, range?: Range): PrintPlan | null {
	const g = range ?? usedRange(s, false);
	if (!g) return null;
	const cols: number[] = [];
	for (let c = g.c1; c <= g.c2; c++) if (!s.hiddenCols.has(c)) cols.push(c);
	const rows: number[] = [];
	for (let r = g.r1; r <= g.r2; r++) if (!s.hidden.has(r)) rows.push(r);
	if (!cols.length || !rows.length) return null;
	const widths = cols.map((c) => s.colWidths.get(c) ?? DEFAULT_COL_W);
	const heights = rows.map((r) => s.rowHeights.get(r) ?? DEFAULT_ROW_H);
	// Cells covered by a merge (not its top-left) are skipped; the top-left spans the visible covered cells.
	const covered = new Set<string>();
	const spans = new Map<string, { colspan: number; rowspan: number }>();
	for (const m of s.merges) {
		const vr = rows.filter((r) => r >= m.r1 && r <= m.r2);
		const vc = cols.filter((c) => c >= m.c1 && c <= m.c2);
		if (!vr.length || !vc.length) continue;
		spans.set(`${vr[0]}:${vc[0]}`, { rowspan: vr.length, colspan: vc.length });
		for (const r of vr) for (const c of vc) if (r !== vr[0] || c !== vc[0]) covered.add(`${r}:${c}`);
	}
	const cells = rows.map((r) => cols.filter((c) => !covered.has(`${r}:${c}`)).map((c) => ({ r, c, ...(spans.get(`${r}:${c}`) ?? { colspan: 1, rowspan: 1 }) })));
	const head = o.repeatFrozen ? rows.filter((r) => r < s.freeze.rows).length : 0;
	const area = pageArea(o);
	const totalW = widths.reduce((a, b) => a + b, 0);
	const totalH = heights.reduce((a, b) => a + b, 0);
	const scale = o.fit === 'actual' ? 1 : o.fit === 'width' ? Math.min(1, area.w / totalW) : Math.min(1, area.w / totalW, area.h / totalH);
	return { range: g, cols, widths, rows, heights, cells, head, scale };
}
