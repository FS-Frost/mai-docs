// Find & replace in sheets (pure), like Google Sheets: values are matched as displayed; formulas only when
// "search within formulas" is on (then the formula text, as shown in the UI language, is matched and replaced).
// Replacing never rewrites a formula unless that option is on, and edits values through their input text.
import { cellKey, keyCol, keyRow } from './addr.ts';
import type { Cell, Workbook } from './model.ts';

export type FindOpts = { query: string; matchCase: boolean; wholeCell: boolean; inFormulas: boolean; allSheets: boolean };
export type Match = { sheetId: string; r: number; c: number };

/** How a cell is searched and edited: `shown` = displayed text, `input` = what the editor shows (formula or raw value). */
export type CellText = { shown: (sheetId: string, r: number, c: number) => string; input: (cell: Cell) => string };

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function haystack(cell: Cell, sheetId: string, r: number, c: number, opts: FindOpts, txt: CellText) {
	return cell.f && opts.inFormulas ? txt.input(cell) : txt.shown(sheetId, r, c);
}

export function matchesText(hay: string, opts: FindOpts) {
	if (!opts.query) return false;
	const a = opts.matchCase ? hay : hay.toLocaleLowerCase();
	const q = opts.matchCase ? opts.query : opts.query.toLocaleLowerCase();
	return opts.wholeCell ? a === q : a.includes(q);
}

/** Matches in reading order: the active sheet first (then the following ones, wrapping), rows then columns. */
export function findMatches(wb: Workbook, activeId: string, opts: FindOpts, txt: CellText): Match[] {
	if (!opts.query) return [];
	const i0 = Math.max(0, wb.sheets.findIndex((s) => s.id === activeId));
	const order = opts.allSheets ? [...wb.sheets.slice(i0), ...wb.sheets.slice(0, i0)] : [wb.sheets[i0]];
	const out: Match[] = [];
	for (const s of order) {
		const keys = [...s.cells.keys()].sort((a, b) => a - b);
		for (const k of keys) {
			const cell = s.cells.get(k)!;
			const r = keyRow(k);
			const c = keyCol(k);
			if (matchesText(haystack(cell, s.id, r, c, opts, txt), opts)) out.push({ sheetId: s.id, r, c });
		}
	}
	return out;
}

/** Replacement in one text: every occurrence (or the whole cell). */
export function replaceText(text: string, opts: FindOpts, replacement: string) {
	if (opts.wholeCell) return matchesText(text, opts) ? replacement : text;
	return text.replace(new RegExp(esc(opts.query), opts.matchCase ? 'g' : 'gi'), () => replacement);
}

/**
 * New input text for a matched cell, or null when it must not change: formulas without "search within formulas",
 * or a value whose match is only in its formatting (e.g. "$" of a currency format), like Sheets.
 */
export function replacementInput(cell: Cell | undefined, opts: FindOpts, replacement: string, txt: CellText): string | null {
	if (!cell) return null;
	if (cell.f && !opts.inFormulas) return null;
	const input = txt.input(cell);
	if (!matchesText(input, opts)) return null;
	const next = replaceText(input, opts, replacement);
	return next === input ? null : next;
}

export const matchKey = (m: Match) => `${m.sheetId}|${cellKey(m.r, m.c)}`;
