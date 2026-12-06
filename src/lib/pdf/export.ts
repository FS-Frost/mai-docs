// Download of a stored PDF: the original bytes, form values filled in by pdf.js (saveDocument keeps the original
// structure and writes an update), then the annotations drawn onto the pages with pdf-lib (they become part of the
// page, so every reader shows them the same way).
import { BlendMode, LineCapStyle, PDFDocument, rgb, StandardFonts } from 'pdf-lib';
import { annotBox, quadBox, winAnsi, wrap, type PdfAnnot, type PdfContent } from './model.ts';

const hexRgb = (h: string) => {
	const n = parseInt(h.replace('#', '').padEnd(6, '0').slice(0, 6), 16);
	return rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
};

export type LoadBytes = (blobId: string) => Promise<Uint8Array | null>;
/** Writes the form values into the PDF (browser: pdf.js); returns the bytes unchanged when there are none. */
export type FillForms = (bytes: Uint8Array, fields: PdfContent['fields']) => Promise<Uint8Array>;

export async function mergePdf(c: PdfContent, load: LoadBytes, fill?: FillForms): Promise<Uint8Array> {
	let bytes = await load(c.blobId);
	if (!bytes) throw new Error('PDF missing');
	if (fill && Object.keys(c.fields).length) bytes = await fill(bytes, c.fields);
	if (!c.annots.length) return bytes;
	const doc = await PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false });
	await drawAnnots(doc, c.annots, load);
	return doc.save();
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
		} else if (a.kind === 'note') {
			const b = annotBox(a);
			const pad = 4;
			page.drawRectangle({ x: b.x1, y: b.y1, width: b.x2 - b.x1, height: b.y2 - b.y1, color: rgb(1, 0.98, 0.85), borderColor: hexRgb(a.color), borderWidth: 1 });
			const lines = wrap(winAnsi(a.text), b.x2 - b.x1 - pad * 2, (s) => font.widthOfTextAtSize(s, a.size));
			let y = b.y2 - pad - a.size;
			for (const line of lines) {
				if (y < b.y1) break;
				page.drawText(line, { x: b.x1 + pad, y, size: a.size, font, color: rgb(0.1, 0.1, 0.12) });
				y -= a.size * 1.25;
			}
		} else if (a.kind === 'image') {
			const data = await load(a.blobId);
			if (!data) continue;
			const img = await doc.embedPng(data);
			page.drawImage(img, { x: a.x1, y: a.y1, width: a.x2 - a.x1, height: a.y2 - a.y1 });
		}
	}
}
