// PDF viewer (Edge-like): page rotations, upright text for rotated views, paragraphs for read aloud, and the
// downloaded PDF with rotations and free text.
import { describe, expect, test } from 'bun:test';
import { PDFDocument, StandardFonts } from 'pdf-lib';
import { paragraphs, rotate, viewFrame, type PdfContent, type TextItem } from '../src/lib/pdf/model.ts';
import { mergePdf, rotatedPdf } from '../src/lib/pdf/export.ts';

async function pdfText(bytes: Uint8Array): Promise<string[]> {
	const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs');
	const task = getDocument({ data: bytes.slice(), verbosity: 0 });
	const doc = await task.promise;
	const out: string[] = [];
	for (let i = 1; i <= doc.numPages; i++) out.push((await (await doc.getPage(i)).getTextContent()).items.map((x) => ('str' in x ? x.str : '')).join(' '));
	await task.destroy();
	return out;
}

async function sample(pages = 3) {
	const d = await PDFDocument.create();
	const font = await d.embedFont(StandardFonts.Helvetica);
	for (let i = 1; i <= pages; i++) d.addPage([400, 600]).drawText(`Page ${i}`, { x: 40, y: 540, size: 18, font });
	return d.save();
}

describe('rotation', () => {
	test('rotate all pages or one, wrapping at 360 and dropping zeros', () => {
		let r = rotate(undefined, 3, 90);
		expect(r).toEqual({ 1: 90, 2: 90, 3: 90 });
		r = rotate(r, 3, 90, 2);
		expect(r).toEqual({ 1: 90, 2: 180, 3: 90 });
		r = rotate(rotate(rotate(r, 3, 90), 3, 90), 3, 90);
		expect(r).toEqual({ 2: 90 });
	});
	test('rotatedPdf and mergePdf add the rotation to the pages', async () => {
		const src = await sample();
		expect(await rotatedPdf(src, {})).toBe(src);
		const rot = await PDFDocument.load(await rotatedPdf(src, { 1: 90, 3: 270 }));
		expect(rot.getPages().map((p) => p.getRotation().angle)).toEqual([90, 0, 270]);
		const c: PdfContent = { v: 1, kind: 'pdf', blobId: 'b', pages: 3, annots: [], fields: {}, rotation: { 2: 180 } };
		const merged = await PDFDocument.load(await mergePdf(c, async () => src));
		expect(merged.getPages().map((p) => p.getRotation().angle)).toEqual([0, 180, 0]);
	});
});

describe('text in rotated views', () => {
	test('view frame: directions and top-left corner for each rotation', () => {
		const b = { x1: 10, y1: 20, x2: 110, y2: 60 };
		expect(viewFrame(0, b)).toMatchObject({ tl: { x: 10, y: 60 }, width: 100, height: 40 });
		expect(viewFrame(90, b)).toMatchObject({ u: { x: 0, y: 1 }, v: { x: 1, y: 0 }, tl: { x: 10, y: 20 }, width: 40, height: 100 });
		expect(viewFrame(180, b)).toMatchObject({ tl: { x: 110, y: 20 } });
		expect(viewFrame(270, b)).toMatchObject({ tl: { x: 110, y: 60 } });
	});
	test('free text and notes are exported, also when written on a rotated page', async () => {
		const src = await sample(2);
		const c: PdfContent = {
			v: 1,
			kind: 'pdf',
			blobId: 'b',
			pages: 2,
			fields: {},
			rotation: { 2: 90 },
			annots: [
				{ id: 't', page: 1, kind: 'text', color: '#1971c2', size: 14, text: 'Hola texto libre', x1: 40, y1: 400, x2: 200, y2: 420 },
				{ id: 'r', page: 2, kind: 'text', color: '#000000', size: 12, text: 'Girado', rot: 90, x1: 100, y1: 100, x2: 120, y2: 200 }
			]
		};
		const text = await pdfText(await mergePdf(c, async () => src));
		expect(text[0]).toContain('Hola texto libre');
		expect(text[1]).toContain('Girado');
	});
});

describe('read aloud paragraphs', () => {
	const item = (str: string, x: number, y: number, width = str.length * 6, h = 12, eol = false): TextItem => ({ str, transform: [h, 0, 0, h, x, y], width, height: h, hasEOL: eol });
	test('lines join into paragraphs; gaps split them; hyphenated words are joined', () => {
		const p = paragraphs([
			item('Primer párrafo que sigue', 50, 700),
			item('en la línea siguiente con pala-', 50, 686, 190, 12, true),
			item('bra cortada.', 50, 672, 70),
			item('Segundo párrafo,', 50, 630),
			item('separado', 150, 630)
		]);
		expect(p.map((x) => x.text)).toEqual(['Primer párrafo que sigue en la línea siguiente con palabra cortada.', 'Segundo párrafo, separado']);
		expect(p[0].box.y2).toBeGreaterThan(p[0].box.y1);
		expect(paragraphs([])).toEqual([]);
		// A heading (bigger font) right above the text is read on its own.
		const h = paragraphs([item('Capítulo 1', 60, 780, 120, 24), item('Primer párrafo.', 60, 740, 90, 11)]);
		expect(h.map((x) => x.text)).toEqual(['Capítulo 1', 'Primer párrafo.']);
	});
});
