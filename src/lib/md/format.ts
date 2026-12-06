// Markdown formatting commands as pure text edits (toolbar and shortcuts of the Markdown editor). Each command takes
// the text and the selection and returns ONE replacement plus the new selection (positions in the new text), so the
// editor applies it as one undo step.
export type Edit = { from: number; to: number; insert: string; anchor: number; head: number };
export type Sel = { from: number; to: number };

export type Wrap = 'bold' | 'italic' | 'strike' | 'code';
const MARK: Record<Wrap, string> = { bold: '**', italic: '*', strike: '~~', code: '`' };

/** Toggles inline markers around the selection (or the word at the caret). */
export function toggleWrap(text: string, sel: Sel, kind: Wrap, placeholder: string): Edit {
	const m = MARK[kind];
	let { from, to } = sel;
	if (from === to) {
		// Caret inside a word: wrap the word.
		const before = /[\p{L}\p{N}_]*$/u.exec(text.slice(0, from))?.[0].length ?? 0;
		const after = /^[\p{L}\p{N}_]*/u.exec(text.slice(to))?.[0].length ?? 0;
		from -= before;
		to += after;
	}
	const inner = text.slice(from, to);
	// Already wrapped (markers outside or inside the selection): unwrap.
	if (text.slice(from - m.length, from) === m && text.slice(to, to + m.length) === m && !(kind === 'italic' && text.slice(from - 2, from) === '**' && text.slice(from - 3, from) !== '***')) {
		return { from: from - m.length, to: to + m.length, insert: inner, anchor: from - m.length, head: to - m.length };
	}
	if (inner.length >= 2 * m.length && inner.startsWith(m) && inner.endsWith(m)) {
		const plain = inner.slice(m.length, -m.length);
		return { from, to, insert: plain, anchor: from, head: from + plain.length };
	}
	const body = inner || placeholder;
	return { from, to, insert: m + body + m, anchor: from + m.length, head: from + m.length + body.length };
}

export type Block = 'h1' | 'h2' | 'h3' | 'bullet' | 'ordered' | 'task' | 'quote' | 'paragraph';
const PREFIX_RE = /^(\s*)(#{1,6}\s+|>\s?|[-*+]\s+\[[ xX]\]\s+|[-*+]\s+|\d+[.)]\s+)?/;

/** Sets (or toggles off) a block prefix on every line touched by the selection. */
export function setBlock(text: string, sel: Sel, kind: Block): Edit {
	const start = text.lastIndexOf('\n', sel.from - 1) + 1;
	let end = text.indexOf('\n', sel.to);
	if (end < 0) end = text.length;
	const lines = text.slice(start, end).split('\n');
	const want = (i: number) => ({ h1: '# ', h2: '## ', h3: '### ', bullet: '- ', ordered: `${i + 1}. `, task: '- [ ] ', quote: '> ', paragraph: '' })[kind];
	const has = (l: string) => {
		const p = PREFIX_RE.exec(l)?.[2] ?? '';
		if (kind === 'ordered') return /^\d+[.)]\s+$/.test(p);
		if (kind === 'task') return /^[-*+]\s+\[[ xX]\]\s+$/.test(p);
		if (kind === 'bullet') return /^[-*+]\s+$/.test(p);
		return p.trimEnd() === want(0).trimEnd() && p !== '';
	};
	const nonEmpty = lines.filter((l) => l.trim());
	const allHave = kind !== 'paragraph' && nonEmpty.length > 0 && nonEmpty.every(has);
	let n = 0;
	const out = lines.map((l) => {
		if (!l.trim() && lines.length > 1) return l;
		const [, indent, p = ''] = PREFIX_RE.exec(l) ?? ['', '', ''];
		const rest = l.slice(indent.length + p.length);
		return indent + (allHave ? '' : want(n++)) + rest;
	});
	const insert = out.join('\n');
	const caretAtEnd = sel.from === sel.to;
	return { from: start, to: end, insert, anchor: caretAtEnd ? start + insert.length : start, head: start + insert.length };
}

/** [text](url) with the url selected (or the text placeholder when nothing is selected). */
export function insertLink(text: string, sel: Sel, placeholder: string, image = false): Edit {
	const label = text.slice(sel.from, sel.to);
	const lead = image ? '!' : '';
	if (label) {
		const insert = `${lead}[${label}](https://)`;
		const urlAt = sel.from + lead.length + label.length + 3;
		return { from: sel.from, to: sel.to, insert, anchor: urlAt, head: urlAt + 'https://'.length };
	}
	const insert = `${lead}[${placeholder}](https://)`;
	return { from: sel.from, to: sel.to, insert, anchor: sel.from + lead.length + 1, head: sel.from + lead.length + 1 + placeholder.length };
}

/** Image already stored in the app: ![alt](mai-blob:id) on its own line. */
export function insertImageRef(text: string, sel: Sel, id: string, alt: string): Edit {
	const ref = `![${alt}](mai-blob:${id})`;
	const pre = sel.from > 0 && text[sel.from - 1] !== '\n' ? '\n\n' : '';
	const post = text[sel.to] !== undefined && text[sel.to] !== '\n' ? '\n\n' : '\n';
	const insert = pre + ref + post;
	const at = sel.from + insert.length;
	return { from: sel.from, to: sel.to, insert, anchor: at, head: at };
}

/** Fenced code block around the selected lines (or an empty one). */
export function codeBlock(text: string, sel: Sel): Edit {
	const start = text.lastIndexOf('\n', sel.from - 1) + 1;
	let end = text.indexOf('\n', sel.to);
	if (end < 0) end = text.length;
	const body = text.slice(start, end);
	if (!body.trim()) {
		// Empty line: an empty block with the caret on its first line (after the fence, to type the language).
		const insert = '```\n\n```';
		return { from: start, to: end, insert, anchor: start + 3, head: start + 3 };
	}
	const insert = '```\n' + body + '\n```';
	return { from: start, to: end, insert, anchor: start + 3, head: start + 3 };
}

/** A block on its own lines (horizontal rule, table…), caret placed at `caret` inside it. */
function block(text: string, sel: Sel, content: string, caret: number, caretEnd = caret): Edit {
	const pre = sel.from > 0 && text[sel.from - 1] !== '\n' ? '\n\n' : sel.from > 1 && text[sel.from - 2] !== '\n' ? '\n' : '';
	const post = text[sel.to] === undefined ? '\n' : text[sel.to] === '\n' ? '\n' : '\n\n';
	return { from: sel.from, to: sel.to, insert: pre + content + post, anchor: sel.from + pre.length + caret, head: sel.from + pre.length + caretEnd };
}

export const horizontalRule = (text: string, sel: Sel): Edit => block(text, sel, '---', 3);

/** Table with a header row, `cols` columns and `rows` body rows; the first header cell is selected. */
export function insertTable(text: string, sel: Sel, cols: number, rows: number, header: (i: number) => string): Edit {
	const head = Array.from({ length: cols }, (_, i) => header(i + 1));
	const lines = [`| ${head.join(' | ')} |`, `| ${head.map((h) => '-'.repeat(Math.max(3, h.length))).join(' | ')} |`];
	for (let r = 0; r < rows; r++) lines.push(`| ${head.map((h) => ' '.repeat(Math.max(3, h.length))).join(' | ')} |`);
	return block(text, sel, lines.join('\n'), 2, 2 + head[0].length);
}

/** Enter in a list item continues the list ("- ", "1. " + 1, "- [ ] "); on an empty item it ends the list. Null = not a list line. */
export function continueList(text: string, pos: number): Edit | null {
	const start = text.lastIndexOf('\n', pos - 1) + 1;
	const line = text.slice(start, pos);
	const m = /^(\s*)([-*+]\s+\[[ xX]\]\s+|[-*+]\s+|(\d+)([.)])\s+|>\s?)/.exec(line);
	if (!m) return null;
	const [prefix, indent] = m;
	if (!line.slice(prefix.length).trim() && text.slice(pos, text.indexOf('\n', pos) < 0 ? text.length : text.indexOf('\n', pos)).trim() === '') {
		// Empty item: end the list (remove the marker).
		return { from: start, to: pos, insert: '', anchor: start, head: start };
	}
	let next = prefix.slice(indent.length);
	if (m[3]) next = `${Number(m[3]) + 1}${m[4]} `;
	else if (/\[[ xX]\]/.test(next)) next = next.replace(/\[[xX]\]/, '[ ]');
	const insert = '\n' + indent + next;
	return { from: pos, to: pos, insert, anchor: pos + insert.length, head: pos + insert.length };
}
