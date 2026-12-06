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
	/** Text box: rect in PDF space (x1,y1 bottom-left; x2,y2 top-right), size in pt. */
	| (Base & { kind: 'note'; x1: number; y1: number; x2: number; y2: number; text: string; size: number })
	/** Signature or stamp picture (PNG blob in the file's blobs). */
	| (Base & { kind: 'image'; x1: number; y1: number; x2: number; y2: number; blobId: string });

/** Form values as pdf.js keeps them (annotationStorage), by widget annotation id. */
export type FieldValues = Record<string, { value?: unknown; [k: string]: unknown }>;

export type PdfContent = { v: 1; kind: 'pdf'; blobId: string; pages: number; annots: PdfAnnot[]; fields: FieldValues };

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
