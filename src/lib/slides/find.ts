// Find and replace across a presentation (block E): text of shapes and table cells, slide by slide in z-order.
// Matches never cross text nodes (a word split by formatting is not found, like a mark boundary in Google Slides).
import type { JSONContent } from '@tiptap/core';
import type { El, SlidesContent } from './model.ts';

export type FindOpts = { matchCase?: boolean; wholeWord?: boolean };
/** One match: element (and table cell) plus the occurrence index inside that element's text. */
export type SlideMatch = { slide: number; el: string; cell?: [number, number]; k: number };

export function findRegex(q: string, o: FindOpts = {}): RegExp | null {
	if (!q) return null;
	const esc = q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
	const body = o.wholeWord ? `(?<![\\p{L}\\p{N}_])${esc}(?![\\p{L}\\p{N}_])` : esc;
	return new RegExp(body, `gu${o.matchCase ? '' : 'i'}`);
}

function countIn(doc: JSONContent | undefined, re: RegExp): number {
	if (!doc) return 0;
	if (doc.type === 'text') return [...(doc.text ?? '').matchAll(re)].length;
	return (doc.content ?? []).reduce((n, c) => n + countIn(c, re), 0);
}

/** Text documents of an element, with the table cell they belong to. */
function docsOf(el: El): { doc: JSONContent | undefined; cell?: [number, number] }[] {
	if (el.kind === 'shape') return [{ doc: el.text }];
	if (el.kind === 'table') return el.cells.flatMap((row, r) => row.map((c, ci) => ({ doc: c.hidden ? undefined : c.text, cell: [r, ci] as [number, number] })));
	return [];
}

export function findInDeck(c: SlidesContent, q: string, o: FindOpts = {}): SlideMatch[] {
	const re = findRegex(q, o);
	if (!re) return [];
	const out: SlideMatch[] = [];
	c.slides.forEach((s, si) => {
		for (const el of s.elements) {
			if (el.locked) continue;
			for (const d of docsOf(el)) {
				const n = countIn(d.doc, re);
				for (let k = 0; k < n; k++) out.push({ slide: si, el: el.id, cell: d.cell, k });
			}
		}
	});
	return out;
}

/** Replaces occurrence `only` (0-based, document order) or every occurrence; returns the new doc and the count. */
export function replaceInDoc(doc: JSONContent | undefined, re: RegExp, repl: string, only?: number): { doc: JSONContent | undefined; n: number } {
	let seen = 0;
	let n = 0;
	const walk = (node: JSONContent): JSONContent => {
		if (node.type === 'text') {
			const text = (node.text ?? '').replace(re, (m) => {
				const i = seen++;
				if (only === undefined || i === only) {
					n++;
					return repl;
				}
				return m;
			});
			return text === node.text ? node : { ...node, text };
		}
		return node.content ? { ...node, content: node.content.map(walk).filter((x) => x.type !== 'text' || x.text) } : node;
	};
	return doc ? { doc: walk(doc), n } : { doc, n: 0 };
}

function replaceEl(el: El, re: RegExp, repl: string, m?: SlideMatch): { el: El; n: number } {
	if (el.kind === 'shape') {
		const r = replaceInDoc(el.text, re, repl, m?.k);
		return r.n ? { el: { ...el, text: r.doc }, n: r.n } : { el, n: 0 };
	}
	if (el.kind === 'table') {
		let n = 0;
		const cells = el.cells.map((row, ri) =>
			row.map((c, ci) => {
				if (c.hidden || (m?.cell && (m.cell[0] !== ri || m.cell[1] !== ci))) return c;
				const r = replaceInDoc(c.text, re, repl, m?.k);
				n += r.n;
				return r.n ? { ...c, text: r.doc } : c;
			})
		);
		return n ? { el: { ...el, cells }, n } : { el, n: 0 };
	}
	return { el, n: 0 };
}

/** Replaces one match (`m`) or all of them (`m` undefined). */
export function replaceInDeck(c: SlidesContent, q: string, repl: string, o: FindOpts = {}, m?: SlideMatch): { content: SlidesContent; n: number } {
	const re = findRegex(q, o);
	if (!re) return { content: c, n: 0 };
	let total = 0;
	const slides = c.slides.map((s, si) => {
		if (m && m.slide !== si) return s;
		let changed = false;
		const elements = s.elements.map((el) => {
			if (el.locked || (m && el.id !== m.el)) return el;
			const r = replaceEl(el, re, repl, m);
			total += r.n;
			if (r.n) changed = true;
			return r.el;
		});
		return changed ? { ...s, elements } : s;
	});
	return { content: total ? { ...c, slides } : c, n: total };
}
