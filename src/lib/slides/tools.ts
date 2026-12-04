// Editing aids for presentations (block E), pure: grid snapping, ruler ticks, paint format (copy an element's
// look onto another) and the speaker notes as text.
import type { JSONContent } from '@tiptap/core';
import { slideTitle, type El, type Fill, type Line, type Shadow, type SlidesContent, type TextBase } from './model.ts';

/** Grid spacing in logical px (1280 px wide slide = 64 cells). */
export const GRID_STEP = 20;
export const snapGrid = (v: number, step = GRID_STEP) => Math.round(v / step) * step;

export type RulerUnit = 'cm' | 'in';
export type Tick = { at: number; major: boolean; label?: string };

/** Ruler ticks along `len` logical px, readable at `scale` (screen px per logical px). */
export function rulerTicks(len: number, unit: RulerUnit, scale: number): Tick[] {
	const unitPx = unit === 'cm' ? 96 / 2.54 : 96;
	const onScreen = unitPx * scale;
	const subs = unit === 'cm' ? (onScreen / 2 >= 6 ? 2 : 1) : onScreen / 8 >= 5 ? 8 : onScreen / 4 >= 5 ? 4 : onScreen / 2 >= 5 ? 2 : 1;
	const labelEvery = Math.max(1, Math.ceil(28 / onScreen));
	const out: Tick[] = [];
	const n = Math.floor((len / unitPx) * subs + 1e-6);
	for (let i = 0; i <= n; i++) {
		const major = i % subs === 0;
		const u = i / subs;
		out.push({ at: Math.round(((i * unitPx) / subs) * 100) / 100, major, label: major && u % labelEvery === 0 ? String(u) : undefined });
	}
	return out;
}

// ---------- Paint format ----------

/** The look of an element, as copied by "paint format". */
export type ElStyle = {
	kind: El['kind'];
	shadow?: Shadow;
	fill?: Fill;
	line?: Line;
	textStyle?: TextBase;
	anchor?: 'top' | 'middle' | 'bottom';
	inset?: number;
	/** Marks of the first text run (font, size, color, bold…), applied to all the target's text. */
	marks?: NonNullable<JSONContent['marks']>;
	border?: Line;
	firstRow?: boolean;
	bandRow?: boolean;
	color?: string;
	stroke?: number;
};

function firstMarks(doc: JSONContent | undefined): NonNullable<JSONContent['marks']> | undefined {
	if (!doc) return undefined;
	if (doc.type === 'text') return doc.marks ?? [];
	for (const c of doc.content ?? []) {
		const m = firstMarks(c);
		if (m) return m;
	}
	return undefined;
}

function withMarks(doc: JSONContent | undefined, marks: NonNullable<JSONContent['marks']>): JSONContent | undefined {
	if (!doc) return doc;
	if (doc.type === 'text') return { ...doc, marks: structuredClone(marks) };
	return doc.content ? { ...doc, content: doc.content.map((c) => withMarks(c, marks)!) } : doc;
}

export function pickStyle(el: El): ElStyle {
	const st: ElStyle = { kind: el.kind, shadow: el.shadow ? structuredClone(el.shadow) : undefined };
	if (el.kind === 'shape') Object.assign(st, structuredClone({ fill: el.fill, line: el.line, textStyle: el.textStyle, anchor: el.anchor, inset: el.inset }), { marks: firstMarks(el.text) });
	else if (el.kind === 'table') {
		const first = el.cells.flat().find((c) => c.text)?.text;
		Object.assign(st, structuredClone({ border: el.border, textStyle: el.textStyle, firstRow: el.firstRow, bandRow: el.bandRow }), { marks: firstMarks(first) });
	} else if (el.kind === 'icon') Object.assign(st, { color: el.color, stroke: el.stroke });
	return st;
}

/** Applies a copied look to an element: what both kinds share (shadow always; fill/line/text for shapes…). */
export function applyStyle(el: El, st: ElStyle): El {
	const out = { ...el, shadow: st.shadow ? structuredClone(st.shadow) : undefined } as El;
	if (!out.shadow) delete out.shadow;
	if (out.kind === 'shape') {
		if (st.fill) out.fill = structuredClone(st.fill);
		if (st.line !== undefined) out.line = structuredClone(st.line);
		if (st.textStyle) out.textStyle = structuredClone(st.textStyle);
		if (st.anchor) out.anchor = st.anchor;
		if (st.inset !== undefined) out.inset = st.inset;
		if (st.marks) out.text = withMarks(out.text, st.marks);
	} else if (out.kind === 'table') {
		if (st.kind === 'table') {
			out.border = structuredClone(st.border ?? null);
			out.firstRow = st.firstRow;
			out.bandRow = st.bandRow;
		}
		if (st.textStyle) out.textStyle = structuredClone(st.textStyle);
		if (st.marks) out.cells = out.cells.map((row) => row.map((c) => (c.text ? { ...c, text: withMarks(c.text, st.marks!) } : c)));
	} else if (out.kind === 'icon') {
		if (st.color) out.color = st.color;
		else if (st.fill?.type === 'solid') out.color = st.fill.color;
		if (st.stroke) out.stroke = st.stroke;
	}
	return out;
}

// ---------- Notes ----------

/** Speaker notes as text: "1. Title" then the notes of each slide. */
export function notesText(c: SlidesContent, slideLabel: (n: number) => string): string {
	return c.slides
		.map((s, i) => {
			const title = slideTitle(s);
			const head = `${i + 1}. ${title || slideLabel(i + 1)}`;
			return `${head}\n${s.notes.trim()}`.trimEnd();
		})
		.join('\n\n')
		.concat('\n');
}
