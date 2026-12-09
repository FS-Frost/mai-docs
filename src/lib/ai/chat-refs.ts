// Cell references in the assistant chat of the sheets editor (pure): the "@…" being typed, the suggestions it
// opens (current selection, sheet names, column headers → the range of their data) and how a choice or a range
// picked on the grid replaces it.
import { colName, rangeA1, type Range } from '../sheets/addr.ts';

/** "@query" right before the caret: `from` = index of "@", `to` = caret. */
export type Mention = { from: number; to: number; query: string };

export type RefItem = { kind: 'selection' | 'sheet' | 'header'; label: string; detail: string; insert: string };

/** The "@…" that ends at the caret, if any. "@" must start the text or follow a space / opening bracket. */
export function mentionAt(text: string, caret: number): Mention | null {
	const before = text.slice(0, caret);
	const m = /(^|[\s([{"'¿¡])@([^\s@]*)$/.exec(before);
	if (!m) return null;
	const from = caret - m[2].length - 1;
	return { from, to: caret, query: m[2] };
}

/** Replaces the mention with `insert` (plus a space unless one follows); returns the new text and caret. */
export function applyMention(text: string, m: Mention, insert: string, keepOpen = false): { text: string; caret: number } {
	const after = text.slice(m.to);
	const sep = keepOpen || /^\s/.test(after) ? '' : ' ';
	const out = text.slice(0, m.from) + insert + sep + after;
	return { text: out, caret: m.from + insert.length + sep.length };
}

/** Sheet name as written before "!" (quoted when it is not a plain word or looks like a cell). */
export function quoteSheet(name: string): string {
	return /^[A-Za-z_À-ɏ][A-Za-z0-9_À-ɏ]*$/.test(name) && !/^[A-Za-z]{1,3}\d+$/.test(name) ? name : `'${name.replace(/'/g, "''")}'`;
}

/** Reference text for a range, prefixed with its sheet when it is not the sheet the chat is about. */
export function refFor(range: Range, sheet: string, home: string): string {
	const a = rangeA1(range);
	return sheet === home ? a : `${quoteSheet(sheet)}!${a}`;
}

/**
 * Column headers of a used range: the first row's texts, each pointing to the data under it (from the next row
 * to the last non-empty cell of that column). Columns without a header or without data are left out.
 */
export function headerItems(used: Range | null, text: (r: number, c: number) => string, max = 50): RefItem[] {
	if (!used) return [];
	const items: RefItem[] = [];
	for (let c = used.c1; c <= used.c2 && items.length < max; c++) {
		const head = text(used.r1, c).trim();
		if (!head) continue;
		let last = -1;
		for (let r = used.r2; r > used.r1; r--)
			if (text(r, c).trim() !== '') {
				last = r;
				break;
			}
		if (last < 0) continue;
		const insert = `${colName(c)}${used.r1 + 2}:${colName(c)}${last + 1}`;
		items.push({ kind: 'header', label: head, detail: insert, insert });
	}
	return items;
}

const fold = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/** Items matching the query: prefix matches first, then substring matches; the selection always first when it matches. */
export function filterItems(items: RefItem[], query: string, max = 8): RefItem[] {
	const q = fold(query);
	if (!q) return items.slice(0, max);
	const starts: RefItem[] = [];
	const has: RefItem[] = [];
	for (const it of items) {
		const l = fold(it.label);
		const d = fold(it.detail);
		if (l.startsWith(q) || d.startsWith(q)) starts.push(it);
		else if (l.includes(q) || d.includes(q)) has.push(it);
	}
	return [...starts, ...has].slice(0, max);
}
