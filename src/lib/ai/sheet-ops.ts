// Assistant edits on a workbook, pure: targets ("Hoja1!B2:C9" or "B2"), cell changes from model values (numbers,
// booleans, text, canonical formulas "=SUM(A1:A3)"), style patches and conditional formatting rules. The adapter
// applies the results through Book (one undo group).
import { a1, cellKey, parseRefText, rangeA1, type Range } from '../sheets/addr.ts';
import { tryParse } from '../sheets/formula/parse.ts';
import { parseInput } from '../sheets/input.ts';
import { sheetByName, styleOf, type Cell, type CellStyle, type Sheet, type Workbook } from '../sheets/model.ts';
import { displayText } from '../sheets/format.ts';
import type { CfCond, CfRule, CfStyle } from '../sheets/condformat.ts';
import type { CellChange } from '../sheets/ops.ts';
import { uid } from '../slides/model.ts';
import { contrast, MIN_ASSISTANT } from '../sheets/contrast.ts';

/** Rejects a fill + text color pair that would be hard to read (the error goes back to the model). */
function checkContrast(fill: string | undefined, text: string | undefined) {
	if (!fill || !text) return;
	const c = contrast(fill, text);
	if (c !== null && c < MIN_ASSISTANT)
		throw new Error(`Text color ${text} on fill ${fill} has contrast ${c.toFixed(1)}:1 (minimum ${MIN_ASSISTANT}:1). Use a soft fill with dark text, or a dark fill with white text.`);
}

export const MAX_CELLS = 5000;

/** Sheet + range of a reference; `planned` = sheet names created earlier in the same proposal. */
export function resolveTarget(wb: Workbook, ref: string, activeId: string, planned: string[] = []): { sheet: Sheet | null; sheetName: string; range: Range } {
	const s = String(ref ?? '').trim();
	const bang = s.lastIndexOf('!');
	const name = bang >= 0 ? s.slice(0, bang).replace(/^'(.*)'$/, '$1').replace(/''/g, "'") : '';
	const range = parseRefText(bang >= 0 ? s.slice(bang + 1) : s);
	if (!range) throw new Error(`Invalid range "${s}" (use A1 notation, e.g. B2 or Sheet1!B2:D10)`);
	if (!name) {
		const active = wb.sheets.find((x) => x.id === activeId) ?? wb.sheets[0];
		return { sheet: active, sheetName: active.name, range };
	}
	const sheet = sheetByName(wb, name) ?? null;
	if (!sheet && !planned.some((p) => p.toLowerCase() === name.toLowerCase())) throw new Error(`Sheet not found: "${name}". Sheets: ${wb.sheets.map((x) => x.name).join(', ')}`);
	return { sheet, sheetName: sheet?.name ?? name, range };
}

/** Text the user would see for a cell (formula as typed in canonical form). */
export function cellText(wb: Workbook, s: Sheet, r: number, c: number): string {
	const cell = s.cells.get(cellKey(r, c));
	if (!cell) return '';
	if (cell.f) return `=${cell.f}`;
	return displayText(cell.v, styleOf(wb, cell).numFmt, 'en');
}

/** Cell changes writing `values` (rows) from the top-left of `range`. */
export function cellChanges(wb: Workbook, s: Sheet | null, at: { r: number; c: number }, values: unknown, styleIdx: (st: CellStyle) => number = (st) => styleIndexOf(wb, st)): { changes: CellChange[]; preview: { addr: string; before: string; after: string }[] } {
	if (!Array.isArray(values) || !values.length) throw new Error('values must be a non-empty array of rows');
	const rows = values.map((row) => (Array.isArray(row) ? row : [row]));
	const n = rows.reduce((k, row) => k + row.length, 0);
	if (n > MAX_CELLS) throw new Error(`Too many cells (${n}); at most ${MAX_CELLS} per call`);
	const changes: CellChange[] = [];
	const preview: { addr: string; before: string; after: string }[] = [];
	rows.forEach((row, i) =>
		row.forEach((raw, j) => {
			const r = at.r + i;
			const c = at.c + j;
			const prev = s?.cells.get(cellKey(r, c));
			const next: Cell = prev?.s ? { s: prev.s } : {};
			let shown = '';
			if (raw === null || raw === undefined || raw === '') {
				/* cleared */
			} else if (typeof raw === 'number' || typeof raw === 'boolean') {
				next.v = raw;
				shown = String(raw);
			} else {
				const text = String(raw);
				if (text.startsWith('=')) {
					if (!tryParse(text.slice(1))) throw new Error(`Invalid formula at ${a1(r, c)}: ${text} (use English function names and "," between arguments)`);
					next.f = text.slice(1).trim();
				} else {
					const p = parseInput(text, 'en');
					if (p.f) next.f = p.f;
					else next.v = p.v;
					if (p.numFmt) next.s = styleIdx({ ...styleOf(wb, prev), numFmt: p.numFmt });
				}
				shown = text;
			}
			changes.push([cellKey(r, c), next.v === undefined && !next.f && !next.s ? undefined : next]);
			preview.push({ addr: a1(r, c), before: s ? cellText(wb, s, r, c) : '', after: shown });
		})
	);
	return { changes, preview };
}

// Style index without mutating the workbook (validation / preview); applying passes the real styleIndex.
function styleIndexOf(wb: Workbook, style: CellStyle): number {
	const key = JSON.stringify(style);
	const i = wb.styles.findIndex((x) => JSON.stringify(x) === key);
	return i >= 0 ? i : -1;
}

const COLOR = /^#[0-9a-f]{6}$/i;
const color = (v: unknown, field: string) => {
	if (v === undefined) return undefined;
	if (typeof v !== 'string' || !COLOR.test(v)) throw new Error(`${field} must be a #rrggbb color`);
	return v.toLowerCase();
};

/** Style patch from model args. */
export function stylePatch(a: Record<string, unknown>): Partial<CellStyle> {
	const p: Partial<CellStyle> = {};
	for (const k of ['bold', 'italic', 'underline', 'strike', 'wrap'] as const) if (a[k] !== undefined) p[k] = !!a[k];
	if (a.fill !== undefined) p.fill = a.fill ? color(a.fill, 'fill') : undefined;
	if (a.color !== undefined) p.color = a.color ? color(a.color, 'color') : undefined;
	if (a.number_format !== undefined) p.numFmt = String(a.number_format) || undefined;
	if (a.h_align !== undefined) {
		if (!['left', 'center', 'right'].includes(String(a.h_align))) throw new Error('h_align must be left, center or right');
		p.hAlign = a.h_align as CellStyle['hAlign'];
	}
	if (a.size !== undefined) p.size = Math.max(6, Math.min(72, Number(a.size) || 10));
	if (!Object.keys(p).length) throw new Error('No formatting given');
	checkContrast(p.fill, p.color);
	return p;
}

const NUM_OPS = ['gt', 'gte', 'lt', 'lte', 'eq', 'ne', 'between', 'notBetween'];
const TEXT_OPS = ['contains', 'notContains', 'startsWith', 'endsWith', 'equals'];

/** Conditional formatting rule from model args. */
export function condRule(range: Range, a: Record<string, unknown>): CfRule {
	if (a.type === 'scale') {
		const min = color(a.min_color ?? '#f8696b', 'min_color')!;
		const max = color(a.max_color ?? '#63be7b', 'max_color')!;
		const mid = a.mid_color ? color(a.mid_color, 'mid_color') : undefined;
		return { id: uid(), ranges: [range], type: 'scale', min: { kind: 'min', color: min }, max: { kind: 'max', color: max }, ...(mid ? { mid: { kind: 'percentile', value: 50, color: mid } } : {}) };
	}
	const k = String(a.condition ?? '');
	let cond: CfCond;
	if (k === 'empty' || k === 'not_empty') cond = { kind: k === 'empty' ? 'empty' : 'notEmpty' };
	else if (NUM_OPS.includes(k)) {
		const x = Number(a.value);
		if (!Number.isFinite(x)) throw new Error('value must be a number');
		cond = { kind: 'number', op: k as 'gt', a: x, ...(k === 'between' || k === 'notBetween' ? { b: Number(a.value2) } : {}) };
	} else if (TEXT_OPS.includes(k)) cond = { kind: 'text', op: k as 'contains', value: String(a.value ?? '') };
	else if (k === 'formula') {
		const f = String(a.value ?? '').replace(/^=/, '');
		if (!tryParse(f)) throw new Error('Invalid custom formula');
		cond = { kind: 'formula', f };
	} else throw new Error(`Unknown condition "${k}"`);
	const style: CfStyle = {};
	if (a.fill) style.fill = color(a.fill, 'fill');
	if (a.color) style.color = color(a.color, 'color');
	checkContrast(style.fill, style.color);
	if (a.bold) style.bold = true;
	if (!Object.keys(style).length) style.fill = '#f4cccc';
	return { id: uid(), ranges: [range], type: 'single', cond, style };
}

/** Used range of a sheet (null when empty). */
export function usedRange(s: Sheet): Range | null {
	let r2 = -1;
	let c2 = -1;
	for (const k of s.cells.keys()) {
		const r = Math.floor(k / 16384);
		const c = k % 16384;
		if (r > r2) r2 = r;
		if (c > c2) c2 = c;
	}
	return r2 < 0 ? null : { r1: 0, c1: 0, r2, c2 };
}

/** Range as tab-separated rows of cell texts (formulas as "=..."), limited in size. */
export function rangeTsv(wb: Workbook, s: Sheet, g: Range, maxRows = 200, maxCols = 40): string {
	const rows: string[] = [];
	const r2 = Math.min(g.r2, g.r1 + maxRows - 1);
	const c2 = Math.min(g.c2, g.c1 + maxCols - 1);
	for (let r = g.r1; r <= r2; r++) {
		const cells: string[] = [];
		for (let c = g.c1; c <= c2; c++) cells.push(cellText(wb, s, r, c).replace(/[\t\n]/g, ' '));
		rows.push(`${r + 1}\t${cells.join('\t')}`);
	}
	const head = `\t${Array.from({ length: c2 - g.c1 + 1 }, (_, i) => a1(0, g.c1 + i).replace(/\d+$/, '')).join('\t')}`;
	const more = g.r2 > r2 || g.c2 > c2 ? `\n[range ${rangeA1(g)} truncated to ${rangeA1({ r1: g.r1, c1: g.c1, r2, c2 })}]` : '';
	return `${head}\n${rows.join('\n')}${more}`;
}
