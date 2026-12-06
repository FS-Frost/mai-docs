// Markdown exports (browser): .md (a .zip with images/ when it has app images), standalone HTML, .docx through the
// document exporter, and the text with images inlined as data: URLs (library download).
import { zipSync, strToU8 } from 'fflate';
import { getBlob, blobToDataUrl } from '../storage/blobs.ts';
import { blobIdsIn, mapBlobRefs } from './model.ts';
import { createRenderer, hasFence, loadHighlighter } from './render.ts';
import { sanitizeHtml } from './sanitize.ts';
import { MD_CSS } from './styles.ts';

const EXT: Record<string, string> = { 'image/png': '.png', 'image/jpeg': '.jpg', 'image/gif': '.gif', 'image/webp': '.webp', 'image/svg+xml': '.svg', 'image/avif': '.avif', 'image/bmp': '.bmp' };

async function dataUrls(text: string) {
	const map = new Map<string, string>();
	for (const id of blobIdsIn(text)) {
		const b = await getBlob(id);
		if (b) map.set(id, await blobToDataUrl(b));
	}
	return map;
}

/** The text with app images as data: URLs (one self-contained .md). */
export async function mdWithDataUrls(text: string) {
	const map = await dataUrls(text);
	return mapBlobRefs(text, (id) => map.get(id));
}

/** .md export: plain .md, or a .zip with "<name>.md" and images/ when the text has app images. */
export async function mdPackage(text: string, base: string): Promise<{ blob: Blob; zip: boolean }> {
	const ids = blobIdsIn(text);
	if (!ids.length) return { blob: new Blob([text], { type: 'text/markdown;charset=utf-8' }), zip: false };
	const files: Record<string, Uint8Array> = {};
	const names = new Map<string, string>();
	for (const [i, id] of ids.entries()) {
		const b = await getBlob(id);
		if (!b) continue;
		const name = `images/image-${i + 1}${EXT[b.type] ?? ''}`;
		files[name] = new Uint8Array(await b.arrayBuffer());
		names.set(id, name);
	}
	files[`${base}.md`] = strToU8(mapBlobRefs(text, (id) => names.get(id)));
	return { blob: new Blob([zipSync(files) as BlobPart], { type: 'application/zip' }), zip: true };
}

/** Rendered body HTML for export or print (images as data: URLs, highlighted code, sanitized). */
export async function mdBodyHtml(text: string) {
	const [map, highlight] = await Promise.all([dataUrls(text), hasFence(text) ? loadHighlighter() : undefined]);
	return createRenderer({ sanitize: sanitizeHtml, highlight, image: (id) => map.get(id) })(text);
}

const escapeHtml = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

/** Standalone web page with the preview's look. */
export async function mdHtmlDocument(text: string, title: string, lang: string) {
	const body = await mdBodyHtml(text);
	return `<!doctype html>\n<html lang="${lang}">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1">\n<title>${escapeHtml(title)}</title>\n<style>\nbody{margin:0;background:#fff}\n.md-body{max-width:860px;margin:0 auto;padding:32px 24px}\n${MD_CSS}\n</style>\n</head>\n<body>\n<article class="md-body">\n${body}\n</article>\n</body>\n</html>\n`;
}

/** .docx through the document exporter (Markdown → document JSON, lossy like importing a .md as a document). */
export async function mdDocx(text: string, title: string, locale: 'es' | 'en') {
	const [{ markdownToJSON }, { newDocContent }, { buildDocx, docxBytes }, { loadDocxImage }, { chartImage }] = await Promise.all([
		import('../docs/io/markdown.ts'),
		import('../docs/model.ts'),
		import('../docs/io/docx-export.ts'),
		import('../docs/io/images.ts'),
		import('../docs/io/export.ts')
	]);
	const c = newDocContent(locale, markdownToJSON(text));
	return new Uint8Array(await docxBytes(await buildDocx(c.doc, c.page, loadDocxImage, title, chartImage)));
}
