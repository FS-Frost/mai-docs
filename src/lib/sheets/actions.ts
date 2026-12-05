// Spreadsheet commands shared by the toolbar, context menu and keyboard shortcuts.
import { i18n, t } from '../i18n/index.svelte.ts';
import { toast } from '../client/toast.svelte.ts';
import { changeDecimals, displayText, presetCode, type FmtPreset } from './format.ts';
import { copyFillChanges } from './ops.ts';
import { jsDateToSerial } from './values.ts';
import { hasContent, usedRange, type BorderSide, type CellStyle } from './model.ts';
import type { SheetView } from './view.svelte.ts';
import { cellKey } from './addr.ts';
import { duplicateRows, resolveSeparator, splitText, trimSpaces, type Separator } from './cleanup.ts';
import { shiftFormula } from './formula/refs.ts';
import type { CellChange } from './ops.ts';
import type { Value } from './values.ts';

export type BorderPreset = 'all' | 'outer' | 'top' | 'bottom' | 'left' | 'right' | 'none';

export function toggleStyle(v: SheetView, key: 'bold' | 'italic' | 'underline' | 'strike' | 'wrap') {
	const on = !v.styleHere[key];
	v.book.setStyle(v.sheet.id, v.ranges, { [key]: on || undefined });
}

export function setStyle(v: SheetView, patch: Partial<CellStyle>) {
	v.book.setStyle(v.sheet.id, v.ranges, patch);
}

export function setNumFmt(v: SheetView, preset: FmtPreset | { code: string }) {
	const code = typeof preset === 'string' ? presetCode(preset, i18n.locale) : preset.code;
	v.book.setStyle(v.sheet.id, v.ranges, { numFmt: code });
}

export function decimals(v: SheetView, delta: 1 | -1) {
	const s = v.sheet;
	v.book.setStyle(v.sheet.id, v.ranges, (st, r, c) => {
		const val = v.book.cell(s, r, c)?.v;
		if (typeof val !== 'number' && !st.numFmt) return st;
		return { ...st, numFmt: changeDecimals(st.numFmt, val, delta) };
	});
}

export function borders(v: SheetView, preset: BorderPreset, color = '#000000') {
	const side: BorderSide = { style: 'thin', color };
	const ranges = v.book.clampRanges(v.sheet, v.ranges);
	v.book.setStyle(v.sheet.id, ranges, (st, r, c) => {
		const g = ranges.find((x) => r >= x.r1 && r <= x.r2 && c >= x.c1 && c <= x.c2)!;
		const b = { ...(st.border ?? {}) };
		switch (preset) {
			case 'none':
				return { ...st, border: undefined };
			case 'all':
				return { ...st, border: { top: side, bottom: side, left: side, right: side } };
			case 'outer':
				if (r === g.r1) b.top = side;
				if (r === g.r2) b.bottom = side;
				if (c === g.c1) b.left = side;
				if (c === g.c2) b.right = side;
				break;
			case 'top':
				if (r === g.r1) b.top = side;
				break;
			case 'bottom':
				if (r === g.r2) b.bottom = side;
				break;
			case 'left':
				if (c === g.c1) b.left = side;
				break;
			case 'right':
				if (c === g.c2) b.right = side;
				break;
		}
		return { ...st, border: b };
	});
}

export function mergeToggle(v: SheetView) {
	const s = v.sheet;
	const g = v.primary;
	const merged = s.merges.some((m) => m.r1 <= g.r2 && g.r1 <= m.r2 && m.c1 <= g.c2 && g.c1 <= m.c2);
	if (merged) v.book.unmerge(s.id, v.ranges);
	else {
		let lost = false;
		for (const [k, c] of s.cells) {
			const r = Math.floor(k / 16384);
			const col = k % 16384;
			if (r >= g.r1 && r <= g.r2 && col >= g.c1 && col <= g.c2 && !(r === g.r1 && col === g.c1) && (c.f || (c.v !== undefined && c.v !== null && c.v !== ''))) lost = true;
		}
		v.book.merge(s.id, v.book.clampRanges(s, v.ranges));
		if (lost) toast.info(t().sheet.mergeLoses);
		v.selectRange(v.book.clampRanges(s, [g])[0]);
	}
}

export function freeze(v: SheetView, rows: number, cols: number) {
	v.book.setFreeze(v.sheet.id, rows, cols);
}

/** Range to sort/filter: the selection, or the used block around the active cell when a single cell is selected. */
export function dataRange(v: SheetView) {
	const g = v.primary;
	const s = v.sheet;
	if (g.r1 !== g.r2 || g.c1 !== g.c2) return v.book.clampRanges(s, [g])[0];
	return usedRange(s, true) ?? g;
}

export function sort(v: SheetView, desc: boolean) {
	const g = dataRange(v);
	const header = g.r1 === 0 && hasHeader(v, g);
	v.book.sort(v.sheet.id, g, v.active.c, desc, header);
}

/** Heuristic: first row is text and the second has at least one number, or the filter range header. */
function hasHeader(v: SheetView, g: { r1: number; c1: number; c2: number }) {
	const s = v.sheet;
	if (s.filter && s.filter.range.r1 === g.r1) return true;
	let text = 0;
	let nums = 0;
	for (let c = g.c1; c <= g.c2; c++) {
		const a = v.book.cell(s, g.r1, c)?.v;
		const b = v.book.cell(s, g.r1 + 1, c)?.v;
		if (typeof a === 'string') text++;
		if (typeof b === 'number') nums++;
	}
	return text > 0 && nums > 0;
}

export function toggleFilter(v: SheetView) {
	const s = v.sheet;
	if (s.filter) v.book.setFilter(s.id, undefined);
	else v.book.setFilter(s.id, { range: dataRange(v), criteria: {} });
}

export function insert(v: SheetView, axis: 'row' | 'col', after: boolean) {
	const idx = v.indices(axis);
	const count = Math.max(1, Math.min(idx.length, 1000));
	const at = after ? idx[idx.length - 1] + 1 : idx[0];
	v.book.insert(v.sheet.id, axis, at, count);
}

export function remove(v: SheetView, axis: 'row' | 'col') {
	const idx = v.indices(axis);
	if (!idx.length) return;
	// Contiguous blocks from the end so indices stay valid.
	const blocks: [number, number][] = [];
	for (const i of idx) {
		const last = blocks[blocks.length - 1];
		if (last && i === last[0] + last[1]) last[1]++;
		else blocks.push([i, 1]);
	}
	v.book.group(v.sheet.id, () => {
		for (const [at, n] of blocks.reverse()) v.book.remove(v.sheet.id, axis, at, n);
	});
	v.selectRange({ r1: v.active.r, c1: v.active.c, r2: v.active.r, c2: v.active.c });
}

/** Keyboard shortcuts while the grid has focus (not editing). Returns true when handled. */
export function shortcut(v: SheetView, e: KeyboardEvent, readonly: boolean): boolean {
	const mod = e.ctrlKey || e.metaKey;
	if (!mod) return false;
	const k = e.key.toLowerCase();
	if (k === 'z' && !e.shiftKey) {
		e.preventDefault();
		v.book.undo();
		return true;
	}
	if (k === 'y' || (k === 'z' && e.shiftKey)) {
		e.preventDefault();
		v.book.redo();
		return true;
	}
	if (readonly) return false;
	if (k === 'b' || k === 'i' || k === 'u') {
		e.preventDefault();
		toggleStyle(v, k === 'b' ? 'bold' : k === 'i' ? 'italic' : 'underline');
		return true;
	}
	if (k === '5' && !e.shiftKey) {
		e.preventDefault();
		toggleStyle(v, 'strike');
		return true;
	}
	// Google Sheets shortcuts (Help → Keyboard shortcuts).
	if ((k === 'd' || k === 'r') && !e.shiftKey && !e.altKey) {
		e.preventDefault();
		copyFill(v, k === 'd' ? 'down' : 'right');
		return true;
	}
	// Ctrl+; date, Ctrl+Shift+; time, Ctrl+Alt+Shift+; date and time. e.code: the key, whatever the layout prints.
	if (e.code === 'Semicolon') {
		e.preventDefault();
		insertNow(v, e.shiftKey ? (e.altKey ? 'datetime' : 'time') : 'date');
		return true;
	}
	if (e.code === 'Backquote' && !e.shiftKey) {
		e.preventDefault();
		v.showFormulas = !v.showFormulas;
		return true;
	}
	if (e.code === 'Backslash' && !e.shiftKey) {
		e.preventDefault();
		v.book.clear(v.sheet.id, v.ranges, 'formats');
		return true;
	}
	if (e.shiftKey && !e.altKey && (k === 'e' || k === 'l' || k === 'r')) {
		e.preventDefault();
		setStyle(v, { hAlign: k === 'e' ? 'center' : k === 'l' ? 'left' : 'right' });
		return true;
	}
	const digit = /^Digit([1-6])$/.exec(e.code);
	if (digit && e.shiftKey && !e.altKey) {
		e.preventDefault();
		const presets: (FmtPreset | { code: string })[] = ['number', 'time', 'date', 'currency', 'percent', { code: '0.00E+00' }];
		setNumFmt(v, presets[Number(digit[1]) - 1]);
		return true;
	}
	return false;
}

/** Ctrl+D / Ctrl+R on every selected range, one undo step. */
export function copyFill(v: SheetView, dir: 'down' | 'right') {
	const s = v.sheet;
	const ranges = v.book.clampRanges(s, v.ranges);
	v.book.group(s.id, () => {
		for (const g of ranges) v.book.setCells(s.id, copyFillChanges(s, g, dir));
	});
}

/** Today / now as a value in the selected cells, with the locale's date/time format (Ctrl+;). */
export function insertNow(v: SheetView, what: 'date' | 'time' | 'datetime') {
	const serial = jsDateToSerial(new Date());
	const value = what === 'date' ? Math.floor(serial) : what === 'time' ? serial - Math.floor(serial) : serial;
	const fmt = presetCode(what, i18n.locale);
	const s = v.sheet;
	v.book.group(s.id, () => {
		v.book.setCells(s.id, [[cellKey(v.active.r, v.active.c), { ...v.book.cell(s, v.active.r, v.active.c), v: value, f: undefined }]]);
		v.book.setStyle(s.id, [{ r1: v.active.r, c1: v.active.c, r2: v.active.r, c2: v.active.c }], { numFmt: fmt });
	});
}

/** Text of now in the locale format (Ctrl+; while editing a cell inserts it at the caret). */
export function nowText(what: 'date' | 'time' | 'datetime') {
	const serial = jsDateToSerial(new Date());
	const value = what === 'date' ? Math.floor(serial) : what === 'time' ? serial - Math.floor(serial) : serial;
	return displayText(value, presetCode(what, i18n.locale), i18n.locale);
}

// ---------- Data cleanup ----------

/** Range the cleanup commands work on: the selection, or the data block around the cursor. */
/**
 * Range the cleanup commands work on: the selection, or — with a single cell selected — the block of filled cells
 * around it (Excel's current region: grows while a neighbouring row/column has content).
 */
export function cleanupRange(v: SheetView) {
	const g = v.primary;
	const s = v.sheet;
	if (g.r1 !== g.r2 || g.c1 !== g.c2) return v.book.clampRanges(s, [g])[0];
	const filled = (r: number, c: number) => r >= 0 && c >= 0 && hasContent(s.cells.get(cellKey(r, c)));
	const box = { r1: g.r1, c1: g.c1, r2: g.r2, c2: g.c2 };
	const anyIn = (r1: number, c1: number, r2: number, c2: number) => {
		for (let r = r1; r <= r2; r++) for (let c = c1; c <= c2; c++) if (filled(r, c)) return true;
		return false;
	};
	for (let grew = true; grew; ) {
		grew = false;
		if (box.r1 > 0 && anyIn(box.r1 - 1, box.c1 - 1, box.r1 - 1, box.c2 + 1)) (box.r1--, (grew = true));
		if (anyIn(box.r2 + 1, box.c1 - 1, box.r2 + 1, box.c2 + 1)) (box.r2++, (grew = true));
		if (box.c1 > 0 && anyIn(box.r1 - 1, box.c1 - 1, box.r2 + 1, box.c1 - 1)) (box.c1--, (grew = true));
		if (anyIn(box.r1 - 1, box.c2 + 1, box.r2 + 1, box.c2 + 1)) (box.c2++, (grew = true));
	}
	return box;
}

/** Whether the first row of the data looks like a header (default of the "has header" checkbox). */
export const guessHeader = (v: SheetView) => {
	const g = cleanupRange(v);
	return g.r2 > g.r1 && hasHeader(v, g);
};

/**
 * Removes rows of the range that repeat an earlier row on `cols` (absolute column indices); the rest move up
 * inside the range (cells outside it stay, like Sheets). Returns how many rows were removed.
 */
export function removeDuplicates(v: SheetView, cols: number[], header: boolean): number {
	const s = v.sheet;
	const g = cleanupRange(v);
	const first = g.r1 + (header ? 1 : 0);
	if (!cols.length || first > g.r2) return 0;
	const rows: (Value | undefined)[][] = [];
	for (let r = first; r <= g.r2; r++) rows.push(cols.map((c) => v.book.cell(s, r, c)?.v));
	const dup = new Set(duplicateRows(rows));
	if (!dup.size) return 0;
	const kept: number[] = [];
	for (let i = 0; i < rows.length; i++) if (!dup.has(i)) kept.push(first + i);
	const changes: CellChange[] = [];
	for (let i = 0; first + i <= g.r2; i++) {
		const to = first + i;
		const from = kept[i];
		for (let c = g.c1; c <= g.c2; c++) {
			const cell = from === undefined ? undefined : v.book.cell(s, from, c);
			if (from === to) continue;
			changes.push([cellKey(to, c), cell ? { ...cell, f: cell.f ? shiftFormula(cell.f, to - from, 0) : undefined } : undefined]);
		}
	}
	v.book.setCells(s.id, changes);
	return dup.size;
}

/** Splits text cells of the selected column into the columns to the right (parts parsed like typed input). */
export function splitToColumns(v: SheetView, sep: Separator): number {
	const s = v.sheet;
	const g = { ...cleanupRange(v) };
	if (v.primary.c1 === v.primary.c2) g.c1 = g.c2 = v.primary.c1;
	const texts: { r: number; text: string }[] = [];
	for (let r = g.r1; r <= g.r2; r++) {
		const val = v.book.cell(s, r, g.c1)?.v;
		if (typeof val === 'string' && val) texts.push({ r, text: val });
	}
	const sp = resolveSeparator(sep, texts.map((x) => x.text));
	const parts = texts.map((x) => ({ r: x.r, parts: splitText(x.text, sp) })).filter((x) => x.parts.length > 1);
	if (!parts.length) return 0;
	v.book.group(s.id, () => {
		for (const x of parts) v.book.pasteText(s.id, { r: x.r, c: g.c1 }, [x.parts]);
	});
	return parts.length;
}

/** Trims leading/trailing spaces and collapses repeated ones in the text cells of the selection. */
export function trimSelection(v: SheetView): number {
	const s = v.sheet;
	const changes: CellChange[] = [];
	for (const g of v.book.clampRanges(s, v.ranges))
		for (let r = g.r1; r <= g.r2; r++)
			for (let c = g.c1; c <= g.c2; c++) {
				const cell = v.book.cell(s, r, c);
				if (!cell || cell.f || typeof cell.v !== 'string') continue;
				const t2 = trimSpaces(cell.v);
				if (t2 !== cell.v) changes.push([cellKey(r, c), { ...cell, v: t2 }]);
			}
	v.book.setCells(s.id, changes);
	return changes.length;
}
