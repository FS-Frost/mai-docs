// Assistant edits on a document, pure ProseMirror: each op is applied to a Transaction (positions are computed on
// tr.doc, so ops chain; the selection captured at the start of the turn is mapped through tr.mapping). Applying all
// accepted ops in one transaction = one undo step. Invalid ops throw (the message goes back to the model).
import { Slice, type Node as PMNode, type Schema } from '@tiptap/pm/model';
import type { Transaction } from '@tiptap/pm/state';
import { markdownToJSON } from '../docs/io/markdown.ts';

export type DocSel = { from: number; to: number; text: string };
export type DocOp = { name: string; args: Record<string, unknown> };
export type InsertPos = 'cursor' | 'start' | 'end' | 'after_selection' | 'before_heading' | 'section_start' | 'section_end';

const str = (v: unknown) => (typeof v === 'string' ? v : v === undefined || v === null ? '' : String(v));
const norm = (s: string) => s.replace(/\s+/g, ' ').trim().toLowerCase();

/** Markdown as a slice: a single paragraph becomes inline content (fits inside a sentence), else blocks. */
export function mdSlice(schema: Schema, md: string): Slice {
	const doc = schema.nodeFromJSON(markdownToJSON(md));
	if (doc.childCount === 1 && doc.firstChild!.type.name === 'paragraph') return new Slice(doc.firstChild!.content, 0, 0);
	return new Slice(doc.content, 0, 0);
}

/** Occurrences of `needle` inside single text blocks (inline atoms count as one placeholder character). */
export function findText(doc: PMNode, needle: string, matchCase = true): { from: number; to: number }[] {
	const out: { from: number; to: number }[] = [];
	if (!needle) return out;
	const want = matchCase ? needle : needle.toLowerCase();
	doc.descendants((node, pos) => {
		if (!node.isTextblock) return true;
		let text = '';
		const map: number[] = [];
		node.forEach((child, offset) => {
			const start = pos + 1 + offset;
			if (child.isText) for (let i = 0; i < child.text!.length; i++) (map.push(start + i), (text += child.text![i]));
			else (map.push(start), (text += '￼'));
		});
		map.push(pos + 1 + node.content.size);
		const hay = matchCase ? text : text.toLowerCase();
		for (let i = hay.indexOf(want); i >= 0; i = hay.indexOf(want, i + want.length)) out.push({ from: map[i], to: map[i + want.length] });
		return false;
	});
	return out;
}

/** Heading whose text matches (exactly, else containing), with its section: until the next heading of the same or higher level. */
export function sectionOf(doc: PMNode, heading: string): { head: number; from: number; to: number; level: number } | null {
	const want = norm(heading);
	const heads: { pos: number; node: PMNode }[] = [];
	doc.forEach((node, pos) => {
		if (node.type.name === 'heading') heads.push({ pos, node });
	});
	const hit = heads.find((h) => norm(h.node.textContent) === want) ?? heads.find((h) => norm(h.node.textContent).includes(want));
	if (!hit) return null;
	const level = Number(hit.node.attrs.level) || 1;
	const next = heads.find((h) => h.pos > hit.pos && (Number(h.node.attrs.level) || 1) <= level);
	return { head: hit.pos, from: hit.pos + hit.node.nodeSize, to: next ? next.pos : doc.content.size, level };
}

function mapSel(tr: Transaction, sel: DocSel | null): DocSel | null {
	if (!sel) return null;
	return { from: tr.mapping.map(sel.from, -1), to: tr.mapping.map(sel.to, 1), text: sel.text };
}

/** Selection still holding its text, or the first occurrence of that text, or null. */
function liveSel(tr: Transaction, sel: DocSel | null): DocSel | null {
	const s = mapSel(tr, sel);
	if (!s || s.to <= s.from) return null;
	if (tr.doc.textBetween(s.from, s.to, '\n', '￼') === s.text) return s;
	const first = s.text.split('\n')[0];
	const hit = first ? findText(tr.doc, first)[0] : undefined;
	return hit && !s.text.includes('\n') ? { ...hit, text: s.text } : null;
}

export function insertPos(tr: Transaction, where: InsertPos, sel: DocSel | null, heading?: string): number {
	const doc = tr.doc;
	const s = mapSel(tr, sel);
	switch (where) {
		case 'start':
			return 0;
		case 'end':
			return doc.content.size;
		case 'cursor':
			return s ? s.to : doc.content.size;
		case 'after_selection': {
			if (!s) return doc.content.size;
			const $p = doc.resolve(s.to);
			return $p.depth >= 1 ? $p.after(1) : s.to;
		}
		default: {
			const sec = sectionOf(doc, heading ?? '');
			if (!sec) throw new Error(`Heading not found: "${heading ?? ''}"`);
			return where === 'before_heading' ? sec.head : where === 'section_start' ? sec.from : sec.to;
		}
	}
}

/** Applies one op to the transaction. Throws on invalid input. */
export function applyDocOp(tr: Transaction, op: DocOp, sel: DocSel | null, schema: Schema) {
	const a = op.args;
	switch (op.name) {
		case 'replace_selection': {
			const s = liveSel(tr, sel);
			if (!s) throw new Error('Nothing is selected (or the selected text changed); use insert_markdown or replace_text instead.');
			tr.replaceRange(s.from, s.to, mdSlice(schema, str(a.markdown)));
			return;
		}
		case 'insert_markdown': {
			const md = str(a.markdown);
			if (!md.trim()) throw new Error('markdown is empty');
			const pos = insertPos(tr, (str(a.position) || 'cursor') as InsertPos, sel, str(a.heading));
			tr.replaceRange(pos, pos, mdSlice(schema, md));
			return;
		}
		case 'replace_text': {
			const find = str(a.find);
			const hits = findText(tr.doc, find, a.match_case !== false);
			if (!hits.length) throw new Error(`Text not found: "${find}"`);
			const list = a.all ? hits : hits.slice(0, 1);
			for (const h of [...list].reverse()) {
				const rep = str(a.replace);
				if (rep) tr.insertText(rep, h.from, h.to);
				else tr.delete(h.from, h.to);
			}
			return;
		}
		case 'replace_section': {
			const sec = sectionOf(tr.doc, str(a.heading));
			if (!sec) throw new Error(`Heading not found: "${str(a.heading)}"`);
			const md = str(a.markdown);
			if (md.trim()) tr.replaceRange(sec.from, sec.to, mdSlice(schema, md));
			else tr.delete(sec.from, sec.to);
			return;
		}
		case 'insert_toc': {
			const type = schema.nodes.tableOfContents;
			if (!type) throw new Error('Table of contents not available');
			const pos = insertPos(tr, a.position === 'cursor' ? 'after_selection' : 'start', sel);
			tr.insert(pos, type.create());
			return;
		}
		case 'format_selection': {
			const s = liveSel(tr, sel);
			if (!s) throw new Error('Nothing is selected.');
			for (const m of ['bold', 'italic', 'underline', 'strike'] as const) {
				const t = schema.marks[m];
				if (!t || a[m] === undefined) continue;
				if (a[m]) tr.addMark(s.from, s.to, t.create());
				else tr.removeMark(s.from, s.to, t);
			}
			const level = a.heading === undefined ? undefined : Number(a.heading);
			const align = str(a.align);
			if (level !== undefined || align) {
				tr.doc.nodesBetween(s.from, s.to, (node, pos) => {
					if (!node.isTextblock) return true;
					if (level !== undefined) {
						const type = level > 0 ? schema.nodes.heading : schema.nodes.paragraph;
						tr.setNodeMarkup(pos, type, { ...node.attrs, ...(level > 0 ? { level: Math.min(4, level) } : {}) });
					}
					if (align && 'textAlign' in tr.doc.nodeAt(pos)!.attrs) tr.setNodeAttribute(pos, 'textAlign', align === 'left' ? null : align);
					return false;
				});
			}
			return;
		}
		default:
			throw new Error(`Unknown edit ${op.name}`);
	}
}

/** Text of the document range an op replaces, for the preview. */
export function beforeText(doc: PMNode, op: DocOp, sel: DocSel | null): string {
	if (op.name === 'replace_selection' || op.name === 'format_selection') return sel?.text ?? '';
	if (op.name === 'replace_section') {
		const sec = sectionOf(doc, str(op.args.heading));
		return sec ? doc.textBetween(sec.from, sec.to, '\n', ' ') : '';
	}
	if (op.name === 'replace_text') return str(op.args.find);
	return '';
}

