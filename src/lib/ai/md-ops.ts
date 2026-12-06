// Assistant edit operations on a Markdown text (pure): the same tools as the word processor, applied to the source.
// The selection captured at the turn start travels in each op as `_sel`; if the text moved, it is found again.
import { mdHeadings, sectionRange } from '../md/outline.ts';

export type MdSel = { from: number; to: number; text: string };
export type MdOp = { name: string; args: Record<string, unknown> };

const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, ' ');

/** The selection in the current text (where it was, or the occurrence closest to it). */
function locate(text: string, sel: MdSel | null): { from: number; to: number } | null {
	if (!sel || sel.to <= sel.from) return null;
	if (text.slice(sel.from, sel.to) === sel.text) return { from: sel.from, to: sel.to };
	let best = -1;
	for (let i = text.indexOf(sel.text); i >= 0; i = text.indexOf(sel.text, i + 1)) if (best < 0 || Math.abs(i - sel.from) < Math.abs(best - sel.from)) best = i;
	return best < 0 ? null : { from: best, to: best + sel.text.length };
}

function headingOf(text: string, name: unknown) {
	const want = norm(String(name ?? ''));
	const h = mdHeadings(text).find((x) => norm(x.text) === want) ?? mdHeadings(text).find((x) => norm(x.text).includes(want));
	if (!want || !h) throw new Error(`Heading not found: ${String(name ?? '')}`);
	return h;
}

/** Character offset of the start of a 0-based line (or the end of the text past the last line). */
function lineStart(text: string, line: number) {
	let pos = 0;
	for (let i = 0; i < line; i++) {
		const nl = text.indexOf('\n', pos);
		if (nl < 0) return text.length;
		pos = nl + 1;
	}
	return pos;
}

/** A block of Markdown inserted at `at`, separated from its neighbours by blank lines. */
function insertBlock(text: string, at: number, md: string) {
	const body = md.replace(/^\n+|\n+$/g, '');
	const before = text.slice(0, at);
	const after = text.slice(at);
	const pre = !before || before.endsWith('\n\n') ? '' : before.endsWith('\n') ? '\n' : '\n\n';
	const post = !after ? '\n' : after.startsWith('\n\n') ? '' : after.startsWith('\n') ? '\n' : '\n\n';
	return before + pre + body + post + after;
}

export function applyMdOp(text: string, op: MdOp, sel: MdSel | null, cursor = text.length): string {
	const a = op.args;
	switch (op.name) {
		case 'replace_selection': {
			const s = locate(text, sel);
			if (!s) throw new Error('Nothing is selected');
			return text.slice(0, s.from) + String(a.markdown ?? '') + text.slice(s.to);
		}
		case 'insert_markdown': {
			const md = String(a.markdown ?? '');
			const pos = String(a.position ?? 'cursor');
			if (pos === 'start') return insertBlock(text, 0, md);
			if (pos === 'end') return insertBlock(text, text.length, md);
			if (pos === 'after_selection') {
				const s = locate(text, sel);
				const end = s ? text.indexOf('\n', s.to) : -1;
				return insertBlock(text, s ? (end < 0 ? text.length : end + 1) : cursor, md);
			}
			if (pos === 'before_heading' || pos === 'section_start' || pos === 'section_end') {
				const h = headingOf(text, a.heading);
				const r = sectionRange(text, h);
				const at = pos === 'before_heading' ? lineStart(text, h.line) : pos === 'section_start' ? lineStart(text, h.line + 1) : lineStart(text, r.to + 1);
				return insertBlock(text, at, md);
			}
			const at = Math.max(0, Math.min(cursor, text.length));
			const lineEnd = text.indexOf('\n', at);
			// At the cursor: inline when the caret is inside a line with text, else as a block.
			return text.slice(at === 0 ? 0 : text.lastIndexOf('\n', at - 1) + 1, lineEnd < 0 ? text.length : lineEnd).trim() ? text.slice(0, at) + md + text.slice(at) : insertBlock(text, at, md);
		}
		case 'replace_text': {
			const find = String(a.find ?? '');
			if (!find) throw new Error('Empty search text');
			const flags = a.match_case ? 'g' : 'gi';
			const re = new RegExp(find.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), flags);
			if (!re.test(text)) throw new Error(`Text not found: ${find}`);
			re.lastIndex = 0;
			const rep = String(a.replace ?? '');
			if (a.all) return text.replace(re, () => rep);
			const m = re.exec(text)!;
			return text.slice(0, m.index) + rep + text.slice(m.index + m[0].length);
		}
		case 'replace_section': {
			const h = headingOf(text, a.heading);
			const r = sectionRange(text, h);
			const from = lineStart(text, h.line + 1);
			const to = lineStart(text, r.to + 1);
			const body = String(a.markdown ?? '').replace(/^\n+|\n+$/g, '');
			const rest = text.slice(to);
			return text.slice(0, from) + (body ? `\n${body}\n${rest ? '\n' : ''}` : rest ? '\n' : '') + rest;
		}
		default:
			throw new Error(`Unknown operation ${op.name}`);
	}
}

/** Text an op replaces (for the preview), or ''. */
export function mdBeforeText(text: string, op: MdOp, sel: MdSel | null): string {
	try {
		if (op.name === 'replace_selection') {
			const s = locate(text, sel);
			return s ? text.slice(s.from, s.to) : '';
		}
		if (op.name === 'replace_text') return String(op.args.find ?? '');
		if (op.name === 'replace_section') {
			const h = headingOf(text, op.args.heading);
			const r = sectionRange(text, h);
			return text.slice(lineStart(text, h.line + 1), lineStart(text, r.to + 1)).trim();
		}
	} catch {
		/* shown without "before" */
	}
	return '';
}

/** One change that turns `a` into `b` (common prefix and suffix kept), so the caret and undo stay sensible. */
export function minimalChange(a: string, b: string) {
	let start = 0;
	const max = Math.min(a.length, b.length);
	while (start < max && a.charCodeAt(start) === b.charCodeAt(start)) start++;
	let endA = a.length;
	let endB = b.length;
	while (endA > start && endB > start && a.charCodeAt(endA - 1) === b.charCodeAt(endB - 1)) endA--, endB--;
	return { from: start, to: endA, insert: b.slice(start, endB) };
}
