// Browser exports from a live editor: docx, md, html, txt.
import { generateHTML, type Editor, type JSONContent } from '@tiptap/core';
import { renderChartPng } from '../../charts/render.ts';
import { i18n, t } from '../../i18n/index.svelte.ts';
import { expandStructure, marginBox } from '../structure.ts';
import type { DocChartAttrs } from '../extensions/chart-node.ts';
import { schemaExtensions } from '../extensions/index.ts';
import { jsonToMarkdown } from './markdown.ts';
import { blobToDataUrl, dehydrate, resolveSrc } from '../../storage/blobs.ts';
import { pageDims, plainText, type PageSetup } from '../model.ts';
import { buildDocx, docxBytes, type ChartLoader } from './docx-export.ts';
import { loadDocxImage } from './images.ts';

export type DocFormat = 'docx' | 'md' | 'html' | 'txt';

export const FORMATS: Record<DocFormat, { ext: string; mime: string }> = {
	docx: { ext: '.docx', mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' },
	md: { ext: '.md', mime: 'text/markdown' },
	html: { ext: '.html', mime: 'text/html' },
	txt: { ext: '.txt', mime: 'text/plain' }
};

/** Replaces blob:/mai-blob: image URLs in text with data: URLs (self-contained exports). */
async function inlineImages(text: string): Promise<string> {
	const urls = [...new Set(text.match(/(?:blob:[^"')\s]+|mai-blob:[\w-]+)/g) ?? [])];
	for (const u of urls) {
		const blob = await resolveSrc(u);
		if (blob) text = text.split(u).join(await blobToDataUrl(blob));
	}
	return text;
}

/** Chart block → PNG (Chart.js) for docx; data URL images for md/html. */
async function chartPng(a: Record<string, unknown>) {
	const attrs = a as unknown as DocChartAttrs;
	const blob = await renderChartPng(attrs.options, attrs.data, attrs.width, attrs.height, i18n.locale);
	return { blob, width: attrs.width, height: attrs.height };
}

export const chartImage: ChartLoader = async (a) => {
	const { blob, width, height } = await chartPng(a);
	return { data: new Uint8Array(await blob.arrayBuffer()), type: 'png', width, height };
};

async function chartsAsImages(node: JSONContent): Promise<JSONContent> {
	if (node.type === 'chart') {
		const { blob, width } = await chartPng(node.attrs ?? {});
		const title = (node.attrs as DocChartAttrs | undefined)?.options?.title;
		return { type: 'image', attrs: { src: await blobToDataUrl(blob), alt: title ?? '', width } };
	}
	if (!node.content) return node;
	return { ...node, content: await Promise.all(node.content.map(chartsAsImages)) };
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

export async function exportDoc(editor: Editor, format: DocFormat, page: PageSetup, title: string): Promise<Blob> {
	const { mime } = FORMATS[format];
	// Formats without a table of contents or footnotes get them as plain content (entries, numbers + notes at the end).
	const flat = () => expandStructure(editor.getJSON(), { notes: t().doc.notesHeading });
	switch (format) {
		case 'docx': {
			const doc = await buildDocx(dehydrate(editor.getJSON()), page, loadDocxImage, title, chartImage);
			return new Blob([await docxBytes(doc)], { type: mime });
		}
		case 'md': {
			const md = jsonToMarkdown(await chartsAsImages(flat()));
			return new Blob([await inlineImages(md)], { type: mime });
		}
		case 'html': {
			const d = pageDims(page);
			const m = page.margins;
			const body = await inlineImages(generateHTML(await chartsAsImages(flat()), schemaExtensions()));
			const html = `<!doctype html>
<html><head><meta charset="utf-8"><title>${esc(title)}</title>
<meta name="viewport" content="width=device-width, initial-scale=1">
<style>
@page{size:${d.w}mm ${d.h}mm;margin:${m.top}mm ${m.right}mm ${m.bottom}mm ${m.left}mm}
body{font-family:Arial,Helvetica,sans-serif;font-size:11pt;line-height:1.5;color:#1a1a1a;max-width:${d.w - m.left - m.right}mm;margin:2rem auto;padding:0 1rem}
h1{font-size:20pt}h2{font-size:16pt}h3{font-size:13pt}
table{border-collapse:collapse;width:100%}td,th{border:var(--tb-w,.75pt) solid var(--tb-c,#9a9a9a);padding:.3em .5em;vertical-align:top}th{background:#f2f2f2;text-align:left}table[data-noborder] td,table[data-noborder] th{border:none}
h4{font-size:11.5pt}p.doc-title{font-size:26pt;margin:0 0 .2em}p.doc-subtitle{font-size:15pt;color:#666;margin:0 0 .8em}
td>p,th>p,li>p{margin:0}img{max-width:100%;height:auto}blockquote{border-left:3px solid #ccc;margin-left:0;padding-left:1em;color:#555}
pre{background:#f5f5f5;padding:.7em .9em;border-radius:4px;white-space:pre-wrap}code{font-family:Consolas,monospace}
ul[data-type=taskList]{list-style:none;padding-left:.2em}ul[data-type=taskList] li{display:flex;gap:.5em}
img[data-align=center]{display:block;margin:0 auto}img[data-align=right]{display:block;margin-left:auto}
img[data-wrap=left]{float:left;margin:.2em 1em .5em 0}img[data-wrap=right]{float:right;margin:.2em 0 .5em 1em}
p.caption{font-size:.85em;font-style:italic;color:#555}h1,h2,h3,table{clear:both}
</style></head><body>
${body}
</body></html>`;
			return new Blob([html], { type: mime });
		}
		case 'txt':
			return new Blob([plainText(flat())], { type: `${mime};charset=utf-8` });
	}
}

/** Real PDF of the document (own layout, selectable text). `replaced` = characters the PDF fonts can't show. */
export async function docPdf(editor: Editor, page: PageSetup, title: string): Promise<{ blob: Blob; replaced: boolean }> {
	const { docToPdf } = await import('../../pdf/write-doc.ts');
	const image = async (src: string) => {
		const img = await loadDocxImage(src);
		if (!img) return null;
		if (img.type === 'png' || img.type === 'jpg') return { data: img.data, type: img.type, width: img.width, height: img.height };
		// GIF/BMP: pdf-lib embeds PNG and JPEG only.
		const bmp = await createImageBitmap(new Blob([img.data as BlobPart]));
		const canvas = document.createElement('canvas');
		canvas.width = bmp.width;
		canvas.height = bmp.height;
		canvas.getContext('2d')!.drawImage(bmp, 0, 0);
		const png = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/png'));
		return png ? { data: new Uint8Array(await png.arrayBuffer()), type: 'png' as const, width: bmp.width, height: bmp.height } : null;
	};
	const chart = async (a: Record<string, unknown>) => {
		const c = await chartImage(a);
		return c ? { data: c.data, type: 'png' as const, width: c.width, height: c.height } : null;
	};
	const flat = expandStructure(editor.getJSON(), { notes: t().doc.notesHeading });
	const { bytes, replaced } = await docToPdf(flat, page, { image, chart }, title);
	return { blob: new Blob([bytes as BlobPart], { type: 'application/pdf' }), replaced };
}

/** Applies the document's page setup to printing (@page) and opens the print dialog. */
export function printDoc(page: PageSetup) {
	const d = pageDims(page);
	const m = page.margins;
	let style = document.getElementById('mai-print-page') as HTMLStyleElement | null;
	if (!style) {
		style = document.createElement('style');
		style.id = 'mai-print-page';
		document.head.append(style);
	}
	const first = page.differentFirst ? ` @page :first {${marginBox('top', page.header, true)}${marginBox('bottom', page.footer, true)} }` : '';
	style.textContent = `@page { size: ${d.w}mm ${d.h}mm; margin: ${m.top}mm ${m.right}mm ${m.bottom}mm ${m.left}mm;${marginBox('top', page.header)}${marginBox('bottom', page.footer)} }${first}`;
	window.print();
}
