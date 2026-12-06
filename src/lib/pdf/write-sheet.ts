// Spreadsheet → real PDF (selectable text) with pdf-lib, from the same print plan as Print (sheets/print.ts):
// paper, orientation, margins, fit scale, hidden rows/columns, merges, frozen rows repeated on every page,
// gridlines, cell fill/text color/bold/italic/size/alignment. Wide tables continue on further pages (column bands).
import { PDFDocument, rgb, StandardFonts, type PDFFont, type RGB } from 'pdf-lib';
import { MARGIN_MM, PAPER_MM, planPrint, type PrintOptions, type PrintPlan } from '../sheets/print.ts';
import type { CellStyle, Sheet } from '../sheets/model.ts';
import type { Range } from '../sheets/addr.ts';
import { winAnsi } from './model.ts';

const MM = 72 / 25.4;
const PX = 0.75;
export type CellDisplay = (s: Sheet, r: number, c: number) => { text: string; align: 'left' | 'center' | 'right'; color?: string; style: CellStyle };

const hex = (h: string | undefined): RGB | undefined => {
	const m = /^#?([0-9a-f]{6})$/i.exec((h ?? '').trim());
	if (!m) return undefined;
	const n = parseInt(m[1], 16);
	return rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
};

export async function sheetsToPdf(targets: { sheet: Sheet; range?: Range }[], o: PrintOptions, display: CellDisplay, title = ''): Promise<{ bytes: Uint8Array; replaced: boolean }> {
	const pdf = await PDFDocument.create();
	pdf.setTitle(title);
	const fonts = [StandardFonts.Helvetica, StandardFonts.HelveticaBold, StandardFonts.HelveticaOblique, StandardFonts.HelveticaBoldOblique];
	const F: PDFFont[] = [];
	for (const f of fonts) F.push(await pdf.embedFont(f));
	let replaced = false;
	const [pw, ph] = PAPER_MM[o.paper];
	const [PW, PH] = o.landscape ? [ph * MM, pw * MM] : [pw * MM, ph * MM];
	const m = MARGIN_MM[o.margins] * MM;
	const areaW = PW - 2 * m;
	const areaH = PH - 2 * m;
	const grid = rgb(0.8, 0.8, 0.8);

	for (const t of targets) {
		const plan = planPrint(t.sheet, o, t.range);
		if (!plan) continue;
		const k = plan.scale * PX;
		const W = plan.widths.map((w) => w * k);
		const H = plan.heights.map((h) => h * k);
		// Column bands that fit the page width.
		const bands: [number, number][] = [];
		for (let i = 0; i < W.length; ) {
			let j = i;
			let w = 0;
			while (j < W.length && (w + W[j] <= areaW || j === i)) w += W[j++];
			bands.push([i, j - 1]);
			i = j;
		}
		for (const [c1, c2] of bands) {
			const headH = H.slice(0, plan.head).reduce((s, v) => s + v, 0);
			let r = 0;
			while (r < plan.rows.length) {
				const page = pdf.addPage([PW, PH]);
				// Rows of this page: frozen head (repeated) + as many as fit.
				const rows: number[] = [];
				if (r >= plan.head) for (let h = 0; h < plan.head; h++) rows.push(h);
				let used = r >= plan.head ? headH : 0;
				while (r < plan.rows.length && (used + H[r] <= areaH || rows.length === 0)) {
					used += H[r];
					rows.push(r++);
				}
				drawRows(page, plan, t.sheet, rows, c1, c2, W, H, m, PH, k);
			}
		}
	}
	if (!pdf.getPageCount()) pdf.addPage([PW, PH]);
	return { bytes: await pdf.save(), replaced };

	function drawRows(page: import('pdf-lib').PDFPage, plan: PrintPlan, sheet: Sheet, rows: number[], c1: number, c2: number, W: number[], H: number[], m: number, PH: number, k: number) {
		const xs: number[] = [m];
		for (let c = c1; c <= c2; c++) xs.push(xs[xs.length - 1] + W[c]);
		let y = PH - m;
		for (const ri of rows) {
			const rowCells = plan.cells[ri];
			const top = y;
			for (const cell of rowCells) {
				const ci = plan.cols.indexOf(cell.c);
				if (ci < c1 || ci > c2) continue;
				const span = Math.min(cell.colspan, c2 - ci + 1);
				const w = W.slice(ci, ci + span).reduce((s, v) => s + v, 0);
				const h = H.slice(ri, ri + cell.rowspan).reduce((s, v) => s + v, 0);
				const x = xs[ci - c1];
				const d = display(sheet, cell.r, cell.c);
				const st = d.style;
				const fill = hex(st.fill);
				if (fill) page.drawRectangle({ x, y: top - h, width: w, height: h, color: fill });
				if (o.gridlines) page.drawRectangle({ x, y: top - h, width: w, height: h, borderColor: grid, borderWidth: 0.4 });
				for (const [side, b] of Object.entries(st.border ?? {})) {
					if (!b) continue;
					const col = hex(b.color) ?? rgb(0, 0, 0);
					const th = b.style === 'thick' ? 1.6 : b.style === 'medium' ? 1 : 0.5;
					const seg = side === 'top' ? [x, top, x + w, top] : side === 'bottom' ? [x, top - h, x + w, top - h] : side === 'left' ? [x, top, x, top - h] : [x + w, top, x + w, top - h];
					page.drawLine({ start: { x: seg[0], y: seg[1] }, end: { x: seg[2], y: seg[3] }, thickness: th, color: col });
				}
				if (!d.text) continue;
				const text = winAnsi(d.text.replace(/\n/g, ' '));
				if (text !== d.text.replace(/\n/g, ' ')) replaced = true;
				const f = F[(st.bold ? 1 : 0) + (st.italic ? 2 : 0)];
				const size = (st.size ?? 10) * plan.scale;
				// Clip long text to the cell (no overflow into neighbours in the PDF).
				let s = text;
				const maxW = w - 4 * k;
				while (s && f.widthOfTextAtSize(s, size) > maxW) s = s.slice(0, -1);
				const tw = f.widthOfTextAtSize(s, size);
				const tx = d.align === 'right' ? x + w - 2 * k - tw : d.align === 'center' ? x + (w - tw) / 2 : x + 2 * k;
				const vAlign = st.vAlign ?? 'bottom';
				const ty = vAlign === 'top' ? top - size - 2 * k : vAlign === 'middle' ? top - h / 2 - size * 0.35 : top - h + 3 * k + size * 0.1;
				page.drawText(s, { x: tx, y: ty, size, font: f, color: hex(d.color ?? st.color) ?? rgb(0.1, 0.1, 0.1) });
			}
			y -= H[ri];
		}
	}
}
