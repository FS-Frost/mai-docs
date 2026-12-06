// Download of a stored PDF: the original bytes, form values filled in by pdf.js (saveDocument keeps the original
// structure and writes an update), page rotations, then the annotations drawn onto the pages with pdf-lib (they
// become part of the page, so every reader shows them the same way).
import { BlendMode, degrees, LineCapStyle, PDFDocument, rgb, StandardFonts, type PDFFont, type PDFPage } from 'pdf-lib';
import { annotBox, quadBox, viewFrame, winAnsi, wrap, type PdfAnnot, type PdfContent } from './model.ts';

const hexRgb = (h: string) => {
	const n = parseInt(h.replace('#', '').padEnd(6, '0').slice(0, 6), 16);
	return rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
};

export type LoadBytes = (blobId: string) => Promise<Uint8Array | null>;
/** Writes the form values into the PDF (browser: pdf.js); returns the bytes unchanged when there are none. */
export type FillForms = (bytes: Uint8Array, fields: PdfContent['fields']) => Promise<Uint8Array>;

/** Adds the user's rotations to the pages' own ones. */
export function applyRotation(doc: PDFDocument, rotation: PdfContent['rotation']) {
	for (const [n, deg] of Object.entries(rotation ?? {})) {
		const page = doc.getPages()[Number(n) - 1];
		if (page && deg) page.setRotation(degrees((((page.getRotation().angle + deg) % 360) + 360) % 360));
	}
}

/** The PDF with only the rotations applied (what the viewer shows); the original when there are none. */
export async function rotatedPdf(bytes: Uint8Array, rotation: PdfContent['rotation']): Promise<Uint8Array> {
	if (!rotation || !Object.keys(rotation).length) return bytes;
	const doc = await PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false });
	applyRotation(doc, rotation);
	return doc.save();
}

export async function mergePdf(c: PdfContent, load: LoadBytes, fill?: FillForms): Promise<Uint8Array> {
	let bytes = await load(c.blobId);
	if (!bytes) throw new Error('PDF missing');
	if (fill && Object.keys(c.fields).length) bytes = await fill(bytes, c.fields);
	const rotated = !!c.rotation && Object.keys(c.rotation).length > 0;
	if (!c.annots.length && !rotated) return bytes;
	const doc = await PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false });
	applyRotation(doc, c.rotation);
	await drawAnnots(doc, c.annots, load);
	return doc.save();
}

/** Text lines of a note / free text, upright for the view it was written in (see viewFrame). */
function drawTextBox(page: PDFPage, a: Extract<PdfAnnot, { kind: 'note' | 'text' }>, font: PDFFont) {
	const b = annotBox(a);
	const pad = a.kind === 'note' ? 4 : 0;
	const f = viewFrame(a.rot ?? 0, b);
	if (a.kind === 'note') page.drawRectangle({ x: b.x1, y: b.y1, width: b.x2 - b.x1, height: b.y2 - b.y1, color: rgb(1, 0.98, 0.85), borderColor: hexRgb(a.color), borderWidth: 1 });
	const lines = wrap(winAnsi(a.text), Math.max(1, f.width - pad * 2 + (a.kind === 'text' ? a.size : 0)), (s) => font.widthOfTextAtSize(s, a.size));
	const lh = a.size * 1.25;
	lines.forEach((line, i) => {
		const down = pad + a.size * 0.95 + i * lh;
		if (down > f.height + a.size * 0.3) return;
		page.drawText(line, { x: f.tl.x + f.u.x * pad + f.v.x * down, y: f.tl.y + f.u.y * pad + f.v.y * down, size: a.size, font, color: a.kind === 'note' ? rgb(0.1, 0.1, 0.12) : hexRgb(a.color), rotate: degrees(a.rot ?? 0) });
	});
}

export async function drawAnnots(doc: PDFDocument, annots: PdfAnnot[], load: LoadBytes) {
	const pages = doc.getPages();
	const font = await doc.embedFont(StandardFonts.Helvetica);
	for (const a of annots) {
		const page = pages[a.page - 1];
		if (!page) continue;
		if (a.kind === 'highlight') {
			for (const q of a.quads) {
				const b = quadBox(q);
				page.drawRectangle({ x: b.x1, y: b.y1, width: b.x2 - b.x1, height: b.y2 - b.y1, color: hexRgb(a.color), opacity: 0.4, blendMode: BlendMode.Multiply });
			}
		} else if (a.kind === 'ink') {
			for (const path of a.paths)
				for (let i = 1; i < path.length; i++)
					page.drawLine({ start: path[i - 1], end: path[i], thickness: a.width, color: hexRgb(a.color), lineCap: LineCapStyle.Round });
		} else if (a.kind === 'note' || a.kind === 'text') {
			drawTextBox(page, a, font);
		} else if (a.kind === 'image') {
			const data = await load(a.blobId);
			if (!data) continue;
			const img = await doc.embedPng(data);
			page.drawImage(img, { x: a.x1, y: a.y1, width: a.x2 - a.x1, height: a.y2 - a.y1 });
		}
	}
}
