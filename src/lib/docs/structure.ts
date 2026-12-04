// Document structure helpers shared by the outline, the table of contents, footnotes and the exports:
// headings in document order, footnote texts, and a plain-JSON expansion of `tableOfContents` / `footnote`
// nodes for formats that have no such thing (markdown, html, txt).
import type { JSONContent } from '@tiptap/core';
import type { Node as PMNode } from '@tiptap/pm/model';
import type { HeaderFooter } from './model.ts';

export type HeadingRef = { level: number; text: string; pos: number };

/** Headings (levels 1–4) of a live document, with their positions. */
export function headingsOf(doc: PMNode): HeadingRef[] {
	const out: HeadingRef[] = [];
	doc.descendants((n, pos) => {
		if (n.type.name === 'heading') {
			out.push({ level: Number(n.attrs.level) || 1, text: n.textContent, pos });
			return false;
		}
		return true;
	});
	return out;
}

const textOf = (n: JSONContent): string => (n.type === 'text' ? (n.text ?? '') : (n.content ?? []).map(textOf).join(''));

/** Headings of a JSON document in document order (same order as `headingsOf`). */
export function jsonHeadings(doc: JSONContent): { level: number; text: string }[] {
	const out: { level: number; text: string }[] = [];
	const walk = (n: JSONContent) => {
		if (n.type === 'heading') out.push({ level: Number(n.attrs?.level) || 1, text: textOf(n) });
		else n.content?.forEach(walk);
	};
	walk(doc);
	return out;
}

/** Footnote texts in document order. */
export function jsonFootnotes(doc: JSONContent): string[] {
	const out: string[] = [];
	const walk = (n: JSONContent) => {
		if (n.type === 'footnote') out.push(String(n.attrs?.text ?? ''));
		n.content?.forEach(walk);
	};
	walk(doc);
	return out;
}

/** Header/footer text with its page tokens replaced (screen preview). */
export const hfText = (text: string, page: number | string, pages: number | string) => text.replace(/\{page\}/g, String(page)).replace(/\{pages\}/g, String(pages));

/**
 * Replaces structure nodes with ordinary content: a table of contents becomes one paragraph per heading
 * (indented by level), a footnote becomes its superscript number, and the notes are appended at the end.
 */
export function expandStructure(doc: JSONContent, labels: { notes: string }): JSONContent {
	const heads = jsonHeadings(doc);
	let n = 0;
	const notes: string[] = [];
	const map = (node: JSONContent): JSONContent[] => {
		if (node.type === 'tableOfContents')
			return heads.map((h) => ({ type: 'paragraph', attrs: h.level > 1 ? { indent: h.level - 1 } : {}, content: h.text ? [{ type: 'text', text: h.text }] : [] }));
		if (node.type === 'footnote') {
			notes.push(String(node.attrs?.text ?? ''));
			return [{ type: 'text', text: String(++n), marks: [{ type: 'superscript' }] }];
		}
		if (!node.content) return [node];
		return [{ ...node, content: node.content.flatMap(map) }];
	};
	const out = map(doc)[0];
	if (notes.length)
		out.content = [
			...(out.content ?? []),
			{ type: 'horizontalRule' },
			{ type: 'paragraph', content: [{ type: 'text', text: labels.notes, marks: [{ type: 'bold' }] }] },
			{ type: 'orderedList', content: notes.map((t) => ({ type: 'listItem', content: [{ type: 'paragraph', content: t ? [{ type: 'text', text: t }] : [] }] })) }
		];
	return out;
}

/** CSS string literal. */
const cssStr = (s: string) => `"${s.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, ' ')}"`;

/**
 * Header/footer as a @page margin box (Chromium prints them; Firefox ignores margin boxes).
 * `{page}` / `{pages}` become the page counters.
 */
export function marginBox(edge: 'top' | 'bottom', h: HeaderFooter | undefined, none = false): string {
	if (!h?.text.trim()) return '';
	const content = none
		? 'none'
		: h.text
				.split(/(\{pages?\})/)
				.filter(Boolean)
				.map((p) => (p === '{page}' ? 'counter(page)' : p === '{pages}' ? 'counter(pages)' : cssStr(p)))
				.join(' ');
	return ` @${edge}-${h.align} { content: ${content}; font: 9pt Arial, sans-serif; color: #555; }`;
}
