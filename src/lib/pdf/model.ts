// PDF files in the library (fourth kind, decided 2026-12-05): the original PDF is stored untouched as a blob and the
// user's work is kept apart as JSON — annotations in PDF user space (points, origin bottom-left, so page rotation
// and crop boxes don't matter) and form values by widget id. Both are merged only when the PDF is downloaded.

export type Pt = { x: number; y: number };
/** A quadrilateral in PDF space (text highlight on one line), corners in reading order. */
export type Quad = [Pt, Pt, Pt, Pt];

type Base = { id: string; page: number; color: string };
export type PdfAnnot =
	| (Base & { kind: 'highlight'; quads: Quad[]; text?: string })
	| (Base & { kind: 'ink'; paths: Pt[][]; width: number })
	/**
	 * Note (boxed) or free text: rect in PDF space (x1,y1 bottom-left; x2,y2 top-right), size in pt; rot = how the
	 * page was turned on screen when it was written (0/90/180/270), so the text reads upright in that view.
	 */
	| (Base & { kind: 'note' | 'text'; x1: number; y1: number; x2: number; y2: number; text: string; size: number; rot?: number })
	/** Signature or stamp picture (PNG blob in the file's blobs). */
	| (Base & { kind: 'image'; x1: number; y1: number; x2: number; y2: number; blobId: string });

/** Form values as pdf.js keeps them (annotationStorage), by widget annotation id. */
export type FieldValues = Record<string, { value?: unknown; [k: string]: unknown }>;

/** rotation: degrees added to a page's own rotation (multiples of 90), by page number; applied on display and download. */
export type PdfContent = { v: 1; kind: 'pdf'; blobId: string; pages: number; annots: PdfAnnot[]; fields: FieldValues; rotation?: Record<number, number> };

export const TEXT_SIZES = [10, 12, 14, 18, 24, 32];

/** Rotation after turning page(s) by 90° (all pages when `page` is omitted). */
export function rotate(r: Record<number, number> | undefined, pages: number, by: 90 | -90, page?: number): Record<number, number> {
	const out: Record<number, number> = { ...(r ?? {}) };
	const list = page ? [page] : Array.from({ length: pages }, (_, i) => i + 1);
	for (const p of list) {
		const v = ((((out[p] ?? 0) + by) % 360) + 360) % 360;
		if (v) out[p] = v;
		else delete out[p];
	}
	return out;
}

/**
 * Directions of a view turned by `rot` degrees (clockwise) in PDF space: u = view right, v = view down, and the
 * box corner that is the view's top-left. Used to draw text upright for the view it was written in.
 */
export function viewFrame(rot: number, b: { x1: number; y1: number; x2: number; y2: number }) {
	switch (((rot % 360) + 360) % 360) {
		case 90:
			return { u: { x: 0, y: 1 }, v: { x: 1, y: 0 }, tl: { x: b.x1, y: b.y1 }, width: b.y2 - b.y1, height: b.x2 - b.x1 };
		case 180:
			return { u: { x: -1, y: 0 }, v: { x: 0, y: 1 }, tl: { x: b.x2, y: b.y1 }, width: b.x2 - b.x1, height: b.y2 - b.y1 };
		case 270:
			return { u: { x: 0, y: -1 }, v: { x: -1, y: 0 }, tl: { x: b.x2, y: b.y2 }, width: b.y2 - b.y1, height: b.x2 - b.x1 };
		default:
			return { u: { x: 1, y: 0 }, v: { x: 0, y: -1 }, tl: { x: b.x1, y: b.y2 }, width: b.x2 - b.x1, height: b.y2 - b.y1 };
	}
}

/** Text items of a page (pdf.js getTextContent) → paragraphs to read aloud, with their box in PDF space. */
export type TextItem = { str: string; transform: number[]; width: number; height: number; hasEOL?: boolean };
export type Paragraph = { text: string; box: { x1: number; y1: number; x2: number; y2: number } };
export function paragraphs(items: TextItem[]): Paragraph[] {
	type Line = { text: string; x1: number; x2: number; y: number; h: number };
	const lines: Line[] = [];
	let cur: Line | null = null;
	for (const it of items) {
		if (!it.str && !it.hasEOL) continue;
		const x = it.transform[4];
		const y = it.transform[5];
		const h = Math.abs(it.height || it.transform[3] || 10);
		if (cur && Math.abs(y - cur.y) <= h * 0.5) {
			const gap = x - cur.x2;
			cur.text += (gap > h * 0.2 && !cur.text.endsWith(' ') && !it.str.startsWith(' ') ? ' ' : '') + it.str;
			cur.x2 = Math.max(cur.x2, x + it.width);
			cur.x1 = Math.min(cur.x1, x);
			cur.h = Math.max(cur.h, h);
		} else if (it.str) {
			cur = { text: it.str, x1: x, x2: x + it.width, y, h };
			lines.push(cur);
		}
		if (it.hasEOL) cur = null;
	}
	const out: Paragraph[] = [];
	let p: { lines: Line[] } | null = null;
	for (const ln of lines) {
		const prev = p?.lines[p.lines.length - 1];
		// A new paragraph after a gap bigger than ~1.9 lines, when the font size changes (a heading), or when the
		// previous line ends a sentence and is short.
		const gap = prev ? prev.y - ln.y : 0;
		const sizeJump = prev ? Math.max(prev.h, ln.h) / Math.min(prev.h, ln.h) > 1.3 : false;
		if (!p || !prev || gap > prev.h * 1.9 || gap < 0 || sizeJump || (/[.!?:]$/.test(prev.text.trim()) && prev.x2 - prev.x1 < (p.lines[0].x2 - p.lines[0].x1) * 0.8)) {
			p = { lines: [] };
			out.push({ text: '', box: { x1: 0, y1: 0, x2: 0, y2: 0 } });
		}
		p.lines.push(ln);
		const ls = p.lines;
		out[out.length - 1] = {
			text: ls.map((l) => l.text.trim()).join(' ').replace(/-\s+(?=\p{Ll})/gu, '').replace(/\s+/g, ' ').trim(),
			box: { x1: Math.min(...ls.map((l) => l.x1)), y1: Math.min(...ls.map((l) => l.y - l.h * 0.25)), x2: Math.max(...ls.map((l) => l.x2)), y2: Math.max(...ls.map((l) => l.y + l.h)) }
		};
	}
	return out.filter((x) => x.text);
}

export const HIGHLIGHT_COLORS = ['#ffd43b', '#69db7c', '#74c0fc', '#f783ac', '#ffa94d'];
export const INK_COLORS = ['#e03131', '#1971c2', '#2f9e44', '#000000'];

export const newPdfContent = (blobId: string, pages: number): PdfContent => ({ v: 1, kind: 'pdf', blobId, pages, annots: [], fields: {} });

/** Axis-aligned box of a quad (export draws highlights as rectangles). */
export function quadBox(q: Quad) {
	const xs = q.map((p) => p.x);
	const ys = q.map((p) => p.y);
	return { x1: Math.min(...xs), y1: Math.min(...ys), x2: Math.max(...xs), y2: Math.max(...ys) };
}

/** Bounding box of an annotation in PDF space. */
export function annotBox(a: PdfAnnot): { x1: number; y1: number; x2: number; y2: number } {
	if (a.kind === 'highlight') {
		const b = a.quads.map(quadBox);
		return { x1: Math.min(...b.map((r) => r.x1)), y1: Math.min(...b.map((r) => r.y1)), x2: Math.max(...b.map((r) => r.x2)), y2: Math.max(...b.map((r) => r.y2)) };
	}
	if (a.kind === 'ink') {
		const pts = a.paths.flat();
		return { x1: Math.min(...pts.map((p) => p.x)), y1: Math.min(...pts.map((p) => p.y)), x2: Math.max(...pts.map((p) => p.x)), y2: Math.max(...pts.map((p) => p.y)) };
	}
	return { x1: a.x1, y1: a.y1, x2: a.x2, y2: a.y2 };
}

/** Moves an annotation by (dx, dy) in PDF space. */
export function moveAnnot<T extends PdfAnnot>(a: T, dx: number, dy: number): T {
	const m = (p: Pt) => ({ x: p.x + dx, y: p.y + dy });
	if (a.kind === 'highlight') return { ...a, quads: a.quads.map((q) => q.map(m) as Quad) };
	if (a.kind === 'ink') return { ...a, paths: a.paths.map((p) => p.map(m)) };
	return { ...a, x1: a.x1 + dx, y1: a.y1 + dy, x2: a.x2 + dx, y2: a.y2 + dy };
}

/** Drops points closer than `min` to the previous one (ink smoothing / size). */
export function simplify(pts: Pt[], min = 1.5): Pt[] {
	const out: Pt[] = [];
	for (const p of pts) {
		const last = out[out.length - 1];
		if (!last || Math.hypot(p.x - last.x, p.y - last.y) >= min) out.push({ x: Math.round(p.x * 100) / 100, y: Math.round(p.y * 100) / 100 });
	}
	if (pts.length && out[out.length - 1] !== pts[pts.length - 1] && out.length === 1) out.push(pts[pts.length - 1]);
	return out;
}

/** Text the standard PDF fonts can draw (WinAnsi): other characters become "?". */
export function winAnsi(s: string): string {
	const extra = '€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ';
	return [...s].map((ch) => (ch === '\n' || (ch >= ' ' && ch <= '~') || (ch >= ' ' && ch <= 'ÿ') || extra.includes(ch) ? ch : '?')).join('');
}

/** Lines of `text` wrapped to `width` with a width function (greedy, by words). */
export function wrap(text: string, width: number, measure: (s: string) => number): string[] {
	const out: string[] = [];
	for (const para of text.split('\n')) {
		let line = '';
		for (const word of para.split(/(\s+)/)) {
			const next = line + word;
			if (line && measure(next.trimEnd()) > width) {
				out.push(line.trimEnd());
				line = word.trimStart();
			} else line = next;
		}
		out.push(line.trimEnd());
	}
	return out;
}
