// New formats (block J): legacy Office import (.doc/.ppt/.xls), PDF annotations merged on download, and real PDF
// export of documents and spreadsheets (text read back with pdf.js).
import { describe, expect, test } from 'bun:test';
import { PDFDocument, StandardFonts } from 'pdf-lib';
import { write, utils } from 'xlsx';
import { readDoc, DocError } from '../src/lib/docs/io/doc-binary.ts';
import { readPpt } from '../src/lib/slides/io/ppt-read.ts';
import { xlsToXlsx } from '../src/lib/sheets/io/xls.ts';
import { readXlsx } from '../src/lib/sheets/io/xlsx.ts';
import { jsonToMarkdown } from '../src/lib/docs/io/markdown.ts';
import { textOf, type ShapeEl } from '../src/lib/slides/model.ts';
import { annotBox, moveAnnot, simplify, winAnsi, wrap, type PdfContent } from '../src/lib/pdf/model.ts';
import { mergePdf } from '../src/lib/pdf/export.ts';
import { docToPdf } from '../src/lib/pdf/write-doc.ts';
import { sheetsToPdf } from '../src/lib/pdf/write-sheet.ts';
import { cellKey } from '../src/lib/sheets/addr.ts';
import { newSheet, type CellStyle } from '../src/lib/sheets/model.ts';
import { makeDoc, makePpt } from './legacy-fixtures.ts';

async function pdfText(bytes: Uint8Array): Promise<string[]> {
	const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs');
	const task = getDocument({ data: bytes.slice(), verbosity: 0 });
	const doc = await task.promise;
	const out: string[] = [];
	for (let i = 1; i <= doc.numPages; i++) {
		const tc = await (await doc.getPage(i)).getTextContent();
		out.push(tc.items.map((x) => ('str' in x ? x.str : '')).join(' ').replace(/\s+/g, ' ').trim());
	}
	await task.destroy();
	return out;
}

describe('.doc', () => {
	test('headings, paragraphs, bold run and a table', () => {
		const bytes = makeDoc(
			[
				{ text: 'Informe', istd: 1 },
				{ text: 'Hola mundo cruel.' },
				{ text: 'A1', table: true },
				{ text: 'B1', table: true },
				{ text: '', ttp: true, end: '\x07' },
				{ text: 'A2', table: true },
				{ text: 'B2', table: true },
				{ text: '', ttp: true, end: '\x07' },
				{ text: '\tFin' }
			],
			'mundo'
		);
		const doc = readDoc(bytes);
		expect(doc.content?.[0]).toMatchObject({ type: 'heading', attrs: { level: 1 } });
		const md = jsonToMarkdown(doc);
		expect(md).toContain('# Informe');
		expect(md).toContain('Hola **mundo** cruel.');
		const table = doc.content?.find((n) => n.type === 'table');
		expect(table?.content?.map((r) => r.content?.map((c) => c.content?.[0].content?.[0].text))).toEqual([
			['A1', 'B1'],
			['A2', 'B2']
		]);
		// A leading tab becomes the indent.
		expect(doc.content?.at(-1)).toMatchObject({ type: 'paragraph', attrs: { indent: 1 } });
	});
	test('not a Word file → invalid', () => {
		expect(() => readDoc(new Uint8Array([1, 2, 3]))).toThrow(DocError);
	});
});

describe('.ppt', () => {
	test('slides with titles and bullet bodies, slide size', () => {
		const c = readPpt(makePpt([[[0, 'Resultados'], [1, 'Ventas\rMargen']], [[0, 'Cierre']]]));
		expect(c.size).toEqual({ w: 960, h: 720 });
		expect(c.slides.length).toBe(2);
		const texts = c.slides.map((s) => s.elements.filter((e): e is ShapeEl => e.kind === 'shape').map((e) => textOf(e.text)).filter(Boolean));
		expect(texts[0]).toEqual(['Resultados', 'Ventas\nMargen']);
		expect(c.slides[0].layout).toBe('titleBody');
		expect(texts[1]).toEqual(['Cierre']);
		expect(c.slides[1].layout).toBe('titleOnly');
	});
});

describe('.xls', () => {
	test('values and sheets survive the round trip through .xlsx', async () => {
		const wb = utils.book_new();
		const ws = utils.aoa_to_sheet([
			['Producto', 'Precio'],
			['Café', 2.5],
			['Té', 1.75]
		]);
		ws.B4 = { t: 'n', f: 'SUM(B2:B3)', v: 4.25 };
		ws['!ref'] = 'A1:B4';
		utils.book_append_sheet(wb, ws, 'Ventas');
		utils.book_append_sheet(wb, utils.aoa_to_sheet([['otra']]), 'Hoja2');
		const xls = write(wb, { type: 'array', bookType: 'biff8' }) as ArrayBuffer;
		const { content } = await readXlsx(xlsToXlsx(new Uint8Array(xls)).buffer as ArrayBuffer, (n) => `Hoja${n}`, async () => 'b');
		expect(content.sheets.map((s) => s.name)).toEqual(['Ventas', 'Hoja2']);
		const cells = new Map(content.sheets[0].cells);
		const get = (r: number, c: number) => cells.get(`${r}:${c}`);
		expect(get(1, 0)?.v).toBe('Café');
		expect(get(2, 1)?.v).toBe(1.75);
		// SheetJS Community writes .xls without formulas (only the cached value), so this fixture can't carry one;
		// formulas were checked on real Excel files (Apache POI's FormulaEvalTestData.xls: 1416 formula cells kept).
		expect(get(3, 1)?.v).toBe(4.25);
	});
});

describe('PDF annotations', () => {
	test('model helpers', () => {
		const ink = { id: 'i', page: 1, kind: 'ink' as const, color: '#000000', width: 2, paths: [[{ x: 10, y: 10 }, { x: 10.5, y: 10 }, { x: 30, y: 40 }]] };
		expect(simplify(ink.paths[0])).toEqual([{ x: 10, y: 10 }, { x: 30, y: 40 }]);
		expect(annotBox(ink)).toEqual({ x1: 10, y1: 10, x2: 30, y2: 40 });
		expect(annotBox(moveAnnot(ink, 5, -5))).toEqual({ x1: 15, y1: 5, x2: 35, y2: 35 });
		expect(winAnsi('Año € 中')).toBe('Año € ?');
		expect(wrap('uno dos tres', 7, (s) => s.length)).toEqual(['uno dos', 'tres']);
	});

	test('download = original + form values + annotations drawn on the pages', async () => {
		const src = await PDFDocument.create();
		const font = await src.embedFont(StandardFonts.Helvetica);
		src.addPage([400, 400]).drawText('Original', { x: 50, y: 300, size: 20, font });
		src.addPage([400, 400]);
		const original = await src.save();
		const png = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=='), (c) => c.charCodeAt(0));
		const c: PdfContent = {
			v: 1,
			kind: 'pdf',
			blobId: 'pdf',
			pages: 2,
			fields: { x: { value: 1 } },
			annots: [
				{ id: '1', page: 1, kind: 'highlight', color: '#ffd43b', quads: [[{ x: 50, y: 320 }, { x: 140, y: 320 }, { x: 140, y: 296 }, { x: 50, y: 296 }]] },
				{ id: '2', page: 1, kind: 'note', color: '#e8b600', x1: 200, y1: 100, x2: 360, y2: 160, text: 'Revisar la cifra', size: 11 },
				{ id: '3', page: 2, kind: 'image', color: '#000', blobId: 'sig', x1: 10, y1: 10, x2: 110, y2: 50 },
				{ id: '4', page: 2, kind: 'ink', color: '#e03131', width: 2, paths: [[{ x: 0, y: 0 }, { x: 100, y: 100 }]] }
			]
		};
		let filled = false;
		const bytes = await mergePdf(c, async (id) => (id === 'pdf' ? original : id === 'sig' ? png : null), async (b) => ((filled = true), b));
		expect(filled).toBe(true);
		const text = await pdfText(bytes);
		expect(text[0]).toContain('Original');
		expect(text[0]).toContain('Revisar la cifra');
		const back = await PDFDocument.load(bytes);
		expect(back.getPageCount()).toBe(2);
		// Without annotations or fields the original bytes are returned untouched.
		expect(await mergePdf({ ...c, annots: [], fields: {} }, async () => original)).toBe(original);
	});
});

describe('PDF export', () => {
	test('document: text, headings, lists, tables, header/footer page numbers, pagination', async () => {
		const long = Array.from({ length: 80 }, (_, i) => ({ type: 'paragraph', content: [{ type: 'text', text: `Párrafo número ${i + 1} con algo de texto.` }] }));
		const doc = {
			type: 'doc',
			content: [
				{ type: 'heading', attrs: { level: 1 }, content: [{ type: 'text', text: 'Informe anual' }] },
				{ type: 'paragraph', content: [{ type: 'text', text: 'Hola ' }, { type: 'text', text: 'mundo', marks: [{ type: 'bold' }] }, { type: 'text', text: ' 中' }] },
				{ type: 'bulletList', content: [{ type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Primero' }] }] }] },
				{ type: 'table', content: [{ type: 'tableRow', content: [{ type: 'tableHeader', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Mes' }] }] }, { type: 'tableHeader', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Total' }] }] }] }, { type: 'tableRow', content: [{ type: 'tableCell', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Enero' }] }] }, { type: 'tableCell', content: [{ type: 'paragraph', content: [{ type: 'text', text: '1.200' }] }] }] }] },
				...long
			]
		};
		const page = { size: 'A4' as const, orientation: 'portrait' as const, margins: { top: 25, right: 25, bottom: 25, left: 25 }, footer: { text: 'Página {page} de {pages}', align: 'center' as const } };
		const { bytes, replaced } = await docToPdf(doc, page, { image: async () => null }, 'Informe');
		expect(replaced).toBe(true);
		const text = await pdfText(bytes);
		expect(text.length).toBeGreaterThan(1);
		expect(text[0]).toContain('Informe anual');
		expect(text[0]).toContain('Hola mundo ?');
		expect(text[0]).toContain('Primero');
		expect(text[0]).toContain('Enero');
		expect(text[0]).toContain(`Página 1 de ${text.length}`);
		expect(text.at(-1)).toContain('Párrafo número 80');
	});

	test('spreadsheet: cells with formats, frozen header repeated, column bands', async () => {
		const s = newSheet('Ventas');
		s.freeze = { rows: 1, cols: 0 };
		const styles: CellStyle[] = [{}, { bold: true, fill: '#dddddd' }];
		s.cells.set(cellKey(0, 0), { v: 'Mes', s: 1 });
		s.cells.set(cellKey(0, 1), { v: 'Total', s: 1 });
		for (let r = 1; r <= 120; r++) {
			s.cells.set(cellKey(r, 0), { v: `Mes ${r}` });
			s.cells.set(cellKey(r, 1), { v: r * 10 });
		}
		const display = (sh: typeof s, r: number, c: number) => {
			const cell = sh.cells.get(cellKey(r, c));
			return { text: cell?.v === undefined ? '' : String(cell.v), align: typeof cell?.v === 'number' ? ('right' as const) : ('left' as const), style: styles[cell?.s ?? 0] };
		};
		const { bytes } = await sheetsToPdf([{ sheet: s }], { scope: 'sheet', paper: 'A4', landscape: false, fit: 'actual', gridlines: true, repeatFrozen: true, margins: 'normal' }, display, 'Ventas');
		const text = await pdfText(bytes);
		expect(text.length).toBeGreaterThan(1);
		expect(text[0]).toContain('Mes Total');
		expect(text[0]).toContain('Mes 1 10');
		// The frozen header row is repeated on the next page.
		expect(text[1].startsWith('Mes Total')).toBe(true);
		expect(text.at(-1)).toContain('Mes 120 1200');
	});
});
