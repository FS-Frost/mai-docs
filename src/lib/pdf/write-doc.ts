// Document → real PDF (selectable text) with pdf-lib: our own layout of the Tiptap JSON on the page setup's paper
// and margins — headings, paragraphs (alignment, indent, spacing, line height), bold/italic/underline/strike,
// colors and sizes, lists, task lists, quotes, code, rules, tables (borders, cell colors, column widths), images
// and charts (as PNG), header/footer with {page}/{pages}. Standard PDF fonts (Helvetica/Times/Courier, WinAnsi):
// characters outside Latin-1 are replaced and reported. Pure apart from the injected image/chart loaders.
import { PDFDocument, PDFFont, PDFPage, rgb, StandardFonts, type RGB } from 'pdf-lib';
import type { JSONContent } from '@tiptap/core';
import { hfText } from '../docs/structure.ts';
import { PAGE_MM, type PageSetup } from '../docs/model.ts';
import { winAnsi } from './model.ts';

export type PdfImage = { data: Uint8Array; type: 'png' | 'jpg'; width: number; height: number };
export type DocPdfDeps = { image: (src: string) => Promise<PdfImage | null>; chart?: (attrs: Record<string, unknown>) => Promise<PdfImage | null> };

const MM = 72 / 25.4;
const PX = 0.75; // CSS px → pt
type Fam = 'sans' | 'serif' | 'mono';
type Style = { bold?: boolean; italic?: boolean; underline?: boolean; strike?: boolean; size: number; color: RGB; fam: Fam; bg?: RGB; sup?: boolean; sub?: boolean };
type Word = { text: string; st: Style; w: number; space: boolean };
type Line = { words: Word[]; width: number; height: number; ascent: number };

const hex = (h: string | undefined): RGB | undefined => {
	const m = /^#?([0-9a-f]{6})$/i.exec((h ?? '').trim());
	if (!m) return undefined;
	const n = parseInt(m[1], 16);
	return rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
};
const BLACK = rgb(0.1, 0.1, 0.1);
const famOf = (f: string | undefined): Fam => (!f ? 'sans' : /mono|courier|consol/i.test(f) ? 'mono' : /serif|times|georgia|garamond|cambria|book|palatino/i.test(f) && !/sans/i.test(f) ? 'serif' : 'sans');
const ptOf = (s: unknown): number | undefined => {
	const m = /^([\d.]+)\s*(pt|px)?$/.exec(String(s ?? ''));
	if (!m) return undefined;
	return m[2] === 'px' ? Number(m[1]) * PX : Number(m[1]);
};

export async function docToPdf(doc: JSONContent, page: PageSetup, deps: DocPdfDeps, title = ''): Promise<{ bytes: Uint8Array; replaced: boolean }> {
	const pdf = await PDFDocument.create();
	pdf.setTitle(title);
	const fonts: Record<string, PDFFont> = {};
	const F: Record<Fam, [StandardFonts, StandardFonts, StandardFonts, StandardFonts]> = {
		sans: [StandardFonts.Helvetica, StandardFonts.HelveticaBold, StandardFonts.HelveticaOblique, StandardFonts.HelveticaBoldOblique],
		serif: [StandardFonts.TimesRoman, StandardFonts.TimesRomanBold, StandardFonts.TimesRomanItalic, StandardFonts.TimesRomanBoldItalic],
		mono: [StandardFonts.Courier, StandardFonts.CourierBold, StandardFonts.CourierOblique, StandardFonts.CourierBoldOblique]
	};
	for (const fam of ['sans', 'serif', 'mono'] as Fam[]) for (let i = 0; i < 4; i++) fonts[`${fam}${i}`] = await pdf.embedFont(F[fam][i]);
	const font = (st: Style) => fonts[`${st.fam}${(st.bold ? 1 : 0) + (st.italic ? 2 : 0)}`];
	let replaced = false;
	const clean = (s: string) => {
		const c = winAnsi(s);
		if (c !== s) replaced = true;
		return c;
	};

	const [pw0, ph0] = PAGE_MM[page.size];
	const [PW, PH] = page.orientation === 'landscape' ? [ph0 * MM, pw0 * MM] : [pw0 * MM, ph0 * MM];
	const M = { t: page.margins.top * MM, r: page.margins.right * MM, b: page.margins.bottom * MM, l: page.margins.left * MM };
	const contentW = PW - M.l - M.r;

	const pages: PDFPage[] = [];
	let pg!: PDFPage;
	let y = 0; // distance from the top of the page, in pt
	const newPage = () => {
		pg = pdf.addPage([PW, PH]);
		pages.push(pg);
		y = M.t;
	};
	newPage();
	const room = (h: number) => {
		if (y + h > PH - M.b && y > M.t + 0.5) newPage();
	};

	// ---------- Inline layout ----------

	function words(nodes: JSONContent[] | undefined, base: Style): Word[] {
		const out: Word[] = [];
		for (const n of nodes ?? []) {
			if (n.type === 'hardBreak') {
				out.push({ text: '\n', st: base, w: 0, space: false });
				continue;
			}
			if (n.type === 'footnote') continue;
			if (n.type !== 'text' || !n.text) continue;
			const st: Style = { ...base };
			for (const m of n.marks ?? []) {
				const a = (m.attrs ?? {}) as Record<string, unknown>;
				if (m.type === 'bold') st.bold = true;
				else if (m.type === 'italic') st.italic = true;
				else if (m.type === 'underline' || m.type === 'link') st.underline = true;
				else if (m.type === 'strike') st.strike = true;
				else if (m.type === 'code') st.fam = 'mono';
				else if (m.type === 'superscript') st.sup = true;
				else if (m.type === 'subscript') st.sub = true;
				else if (m.type === 'highlight') st.bg = hex(a.color as string) ?? rgb(1, 0.95, 0.5);
				else if (m.type === 'textStyle') {
					st.color = hex(a.color as string) ?? st.color;
					st.size = ptOf(a.fontSize) ?? st.size;
					if (a.fontFamily) st.fam = famOf(a.fontFamily as string);
				}
				if (m.type === 'link') st.color = hex('#1a56c4')!;
			}
			if (st.sup || st.sub) st.size *= 0.7;
			for (const part of clean(n.text).split(/(\s+)/)) {
				if (!part) continue;
				const space = /^\s+$/.test(part);
				const t = space ? ' ' : part;
				out.push({ text: t, st, w: font(st).widthOfTextAtSize(t, st.size), space });
			}
		}
		return out;
	}

	function lines(ws: Word[], width: number, lh: number): Line[] {
		const out: Line[] = [];
		let cur: Word[] = [];
		let w = 0;
		const push = () => {
			while (cur.length && cur[cur.length - 1].space) w -= cur.pop()!.w;
			const size = Math.max(...cur.map((x) => x.st.size), ws[0]?.st.size ?? 11);
			out.push({ words: cur, width: w, height: size * lh, ascent: size * 0.8 });
			cur = [];
			w = 0;
		};
		for (const word of ws) {
			if (word.text === '\n') {
				push();
				continue;
			}
			if (word.space && !cur.length) continue;
			if (!word.space && w + word.w > width && cur.length) push();
			// A single word longer than the line is split by characters.
			if (!word.space && word.w > width) {
				let piece = '';
				for (const ch of word.text) {
					const nw = font(word.st).widthOfTextAtSize(piece + ch, word.st.size);
					if (nw > width && piece) {
						cur.push({ ...word, text: piece, w: font(word.st).widthOfTextAtSize(piece, word.st.size) });
						w += cur[cur.length - 1].w;
						push();
						piece = ch;
					} else piece += ch;
				}
				word.text = piece;
				word.w = font(word.st).widthOfTextAtSize(piece, word.st.size);
			}
			cur.push(word);
			w += word.w;
		}
		if (cur.length || !out.length) push();
		return out;
	}

	function drawLines(ls: Line[], x: number, width: number, align: string, firstIndent = 0) {
		ls.forEach((ln, i) => {
			room(ln.height);
			const indent = i === 0 ? firstIndent : 0;
			let cx = x + indent + (align === 'center' ? (width - indent - ln.width) / 2 : align === 'right' ? width - indent - ln.width : 0);
			const base = PH - (y + ln.ascent + (ln.height - ln.ascent / 0.8) / 2);
			for (const wd of ln.words) {
				const f = font(wd.st);
				const by = base + (wd.st.sup ? wd.st.size * 0.6 : wd.st.sub ? -wd.st.size * 0.2 : 0);
				if (wd.st.bg) pg.drawRectangle({ x: cx, y: by - wd.st.size * 0.22, width: wd.w, height: wd.st.size * 1.05, color: wd.st.bg });
				if (!wd.space) pg.drawText(wd.text, { x: cx, y: by, size: wd.st.size, font: f, color: wd.st.color });
				if (wd.st.underline) pg.drawLine({ start: { x: cx, y: by - wd.st.size * 0.12 }, end: { x: cx + wd.w, y: by - wd.st.size * 0.12 }, thickness: wd.st.size / 16, color: wd.st.color });
				if (wd.st.strike) pg.drawLine({ start: { x: cx, y: by + wd.st.size * 0.3 }, end: { x: cx + wd.w, y: by + wd.st.size * 0.3 }, thickness: wd.st.size / 16, color: wd.st.color });
				cx += wd.w;
			}
			y += ln.height;
		});
	}

	// ---------- Blocks ----------

	const BASE: Style = { size: 11, color: BLACK, fam: 'sans' };
	const HEAD = [0, 20, 16, 13, 11.5];

	async function block(n: JSONContent, x: number, width: number, ctx: { listMark?: string; base?: Style } = {}) {
		const a = (n.attrs ?? {}) as Record<string, unknown>;
		const base = ctx.base ?? BASE;
		switch (n.type) {
			case 'paragraph':
			case 'heading': {
				const level = n.type === 'heading' ? Math.min(4, Number(a.level) || 1) : 0;
				const docStyle = a.docStyle as string | undefined;
				const st: Style = { ...base, size: level ? HEAD[level] : docStyle === 'title' ? 26 : docStyle === 'subtitle' ? 15 : a.caption ? base.size * 0.85 : base.size, bold: level ? true : base.bold, italic: a.caption ? true : base.italic, color: docStyle === 'subtitle' ? rgb(0.4, 0.4, 0.4) : base.color };
				const before = a.spaceBefore !== undefined && a.spaceBefore !== null ? Number(a.spaceBefore) : level ? st.size * 0.9 : 0;
				const after = a.spaceAfter !== undefined && a.spaceAfter !== null ? Number(a.spaceAfter) : level ? st.size * 0.35 : base.size * 0.6;
				const indent = (Number(a.indent) || 0) * 12.7 * MM;
				const lh = Number(a.lineHeight) || (level ? 1.2 : 1.35);
				y += before;
				const ls = lines(words(n.content, st), width - indent - (a.firstLine ? 12.7 * MM : 0), lh);
				if (ctx.listMark) {
					room(ls[0]?.height ?? st.size);
					pg.drawText(ctx.listMark, { x: x - 14, y: PH - (y + (ls[0]?.ascent ?? st.size * 0.8)), size: st.size, font: font({ ...st, bold: false, italic: false }), color: st.color });
				}
				drawLines(ls, x + indent, width - indent, String(a.textAlign ?? 'left'), a.firstLine ? 12.7 * MM : 0);
				y += after;
				return;
			}
			case 'bulletList':
			case 'orderedList':
			case 'taskList': {
				let i = Number(a.start) || 1;
				for (const item of n.content ?? []) {
					const mark = n.type === 'bulletList' ? '•' : n.type === 'orderedList' ? `${i}.` : item.attrs?.checked ? '[x]' : '[ ]';
					i++;
					let first = true;
					for (const child of item.content ?? []) {
						await block(child, x + 18, width - 18, { listMark: first && (child.type === 'paragraph' || child.type === 'heading') ? mark : undefined, base });
						first = false;
					}
				}
				return;
			}
			case 'blockquote': {
				const top = y;
				const startPage = pg;
				for (const c of n.content ?? []) await block(c, x + 14, width - 14, { base: { ...base, color: rgb(0.33, 0.33, 0.33) } });
				if (pg === startPage) pg.drawLine({ start: { x: x + 3, y: PH - top }, end: { x: x + 3, y: PH - y + base.size * 0.6 }, thickness: 2, color: rgb(0.8, 0.8, 0.8) });
				return;
			}
			case 'codeBlock': {
				const st: Style = { ...base, fam: 'mono', size: 9.5 };
				const text = clean((n.content ?? []).map((c) => c.text ?? '').join(''));
				for (const raw of text.split('\n')) {
					const ls = lines(words([{ type: 'text', text: raw || ' ' }], st), width - 12, 1.3);
					for (const ln of ls) {
						room(ln.height);
						pg.drawRectangle({ x, y: PH - y - ln.height, width, height: ln.height, color: rgb(0.96, 0.96, 0.96) });
						drawLines([ln], x + 6, width - 12, 'left');
					}
				}
				y += 6;
				return;
			}
			case 'horizontalRule':
				room(12);
				y += 6;
				pg.drawLine({ start: { x, y: PH - y }, end: { x: x + width, y: PH - y }, thickness: 0.75, color: rgb(0.7, 0.7, 0.7) });
				y += 6;
				return;
			case 'image':
			case 'chart': {
				const img = n.type === 'chart' ? await deps.chart?.(a) : await deps.image(String(a.src ?? ''));
				if (!img) return;
				const want = Number(a.width) ? Number(a.width) * PX : img.width * PX;
				const w = Math.min(width, want);
				const h = (w * img.height) / Math.max(1, img.width);
				const hh = Math.min(h, PH - M.t - M.b);
				const ww = (hh / h) * w;
				room(hh);
				const embedded = img.type === 'png' ? await pdf.embedPng(img.data) : await pdf.embedJpg(img.data);
				const ix = a.align === 'center' ? x + (width - ww) / 2 : a.align === 'right' ? x + width - ww : x;
				pg.drawImage(embedded, { x: ix, y: PH - y - hh, width: ww, height: hh });
				y += hh + 6;
				return;
			}
			case 'table': {
				const rows = n.content ?? [];
				const ncols = Math.max(...rows.map((r) => (r.content ?? []).reduce((k, c) => k + (Number(c.attrs?.colspan) || 1), 0)), 1);
				// Column widths: from colwidth (px) when every column has one, else equal.
				const first = rows[0]?.content ?? [];
				const cw: number[] = [];
				for (const c of first) for (const w of (c.attrs?.colwidth as number[] | null) ?? Array(Number(c.attrs?.colspan) || 1).fill(0)) cw.push(w);
				const known = cw.length === ncols && cw.every((w) => w > 0);
				const total = known ? cw.reduce((s, w) => s + w, 0) : 0;
				const widths = Array.from({ length: ncols }, (_, i) => (known ? (cw[i] / total) * width : width / ncols));
				const bw = a.borderWidth === 0 ? 0 : Number(a.borderWidth) || 0.75;
				const bc = hex(a.borderColor as string) ?? rgb(0.6, 0.6, 0.6);
				const pad = 4;
				for (const row of rows) {
					// Measure the row (cells as blocks laid out off-page would be complex: text height only).
					const cells = row.content ?? [];
					let col = 0;
					const laid = cells.map((cell) => {
						const span = Number(cell.attrs?.colspan) || 1;
						const w = widths.slice(col, col + span).reduce((s, v) => s + v, 0);
						const cx = x + widths.slice(0, col).reduce((s, v) => s + v, 0);
						col += span;
						const header = cell.type === 'tableHeader';
						const st: Style = { ...base, bold: header || base.bold };
						const paras = (cell.content ?? []).map((p) => lines(words(p.content, st), w - pad * 2, 1.3));
						const h = paras.reduce((s, ls) => s + ls.reduce((k, l) => k + l.height, 0), 0) + pad * 2;
						return { cell, cx, w, paras, h, header, align: String(cell.content?.[0]?.attrs?.textAlign ?? 'left') };
					});
					const rh = Math.max(14, ...laid.map((l) => l.h));
					room(rh);
					const top = y;
					for (const l of laid) {
						const bg = hex(l.cell.attrs?.background as string) ?? (l.header ? rgb(0.95, 0.95, 0.95) : undefined);
						if (bg) pg.drawRectangle({ x: l.cx, y: PH - top - rh, width: l.w, height: rh, color: bg });
						if (bw) pg.drawRectangle({ x: l.cx, y: PH - top - rh, width: l.w, height: rh, borderColor: bc, borderWidth: bw });
						y = top + pad;
						for (const ls of l.paras) drawLines(ls, l.cx + pad, l.w - pad * 2, l.align);
					}
					y = top + rh;
				}
				y += base.size * 0.6;
				return;
			}
			default:
				for (const c of n.content ?? []) await block(c, x, width, ctx);
		}
	}

	for (const n of doc.content ?? []) await block(n, M.l, contentW);

	// ---------- Header / footer ----------
	const total = pages.length;
	const hfFont = fonts.sans0;
	pages.forEach((p, i) => {
		if (i === 0 && page.differentFirst) return;
		for (const [edge, hf] of [['top', page.header], ['bottom', page.footer]] as const) {
			if (!hf?.text.trim()) continue;
			const text = clean(hfText(hf.text, i + 1, total));
			const size = 9;
			const w = hfFont.widthOfTextAtSize(text, size);
			const tx = hf.align === 'left' ? M.l : hf.align === 'right' ? PW - M.r - w : (PW - w) / 2;
			const ty = edge === 'top' ? PH - M.t / 2 - size / 3 : M.b / 2 - size / 3;
			p.drawText(text, { x: tx, y: ty, size, font: hfFont, color: rgb(0.4, 0.4, 0.4) });
		}
	});
	return { bytes: await pdf.save(), replaced };
}
