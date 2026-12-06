// Open files from disk into the library (picker, drag & drop, OS file handlers).
import { newDocContent } from '../docs/model.ts';
import { i18n, t } from '../i18n/index.svelte.ts';
import type { LostKind } from '../sheets/io/xlsx.ts';
import { toContent, type Workbook } from '../sheets/model.ts';
import { uid } from '../storage/db.ts';
import { putBlob } from '../storage/blobs.ts';
import { setHandle } from '../storage/handles.ts';
import { createFile, type FileMeta } from '../storage/library.ts';
import { looksLikeText, SNIFF_BYTES } from './text-detect.ts';

export const ACCEPT = {
	doc: ['.docx', '.doc', '.txt', '.html', '.htm'],
	sheet: ['.xlsx', '.xls', '.csv', '.tsv'],
	slides: ['.pptx', '.ppt'],
	pdf: ['.pdf'],
	md: ['.md', '.markdown']
};
export const ACCEPT_ALL = [...ACCEPT.doc, ...ACCEPT.sheet, ...ACCEPT.slides, ...ACCEPT.pdf, ...ACCEPT.md];

const ext = (name: string) => (/\.[^.]+$/.exec(name.toLowerCase())?.[0] ?? '');
const stem = (name: string) => name.replace(/\.[^.]+$/, '') || name;

/** Known formats get their converter; any other extension (or none) opens as a plain text document when its
 * content is text (checked in importFile), so every file passes this gate. */
export const isSupported = (_name: string) => true;

export type OpenResult = { meta: FileMeta; warnings: string[] };

export async function importFile(file: File, handle?: FileSystemFileHandle, folderId?: string): Promise<OpenResult> {
	const e = ext(file.name);
	const title = stem(file.name);
	const origin = { name: file.name, type: file.type };
	const extra = { origin, folderId };
	const warnings: string[] = [];
	const locale = i18n.locale;
	let meta: FileMeta;
	const unknown = !ACCEPT_ALL.includes(e);
	if (unknown && !looksLikeText(new Uint8Array(await file.slice(0, SNIFF_BYTES).arrayBuffer()))) throw new Error(t().library.notText);
	if (ACCEPT.md.includes(e)) {
		// Markdown is kept exactly as written (md/model.ts); Ctrl+S can write it back without losing anything.
		const { newMdContent } = await import('../md/model.ts');
		meta = await createFile('md', title, newMdContent((await file.text()).replace(/^﻿/, '')), extra);
		if (handle) await setHandle(meta.id, handle);
		return { meta, warnings };
	}
	const { csvToSheet, docFromFile, readXlsx, readPptx, readPpt, xlsToXlsx } = await import('./convert.ts');
	if (e === '.pdf') {
		// Stored untouched; the user's annotations and form values are kept apart (pdf/model.ts).
		const id = uid();
		const bytes = new Uint8Array(await file.arrayBuffer());
		const { pdfInfo } = await import('../pdf/pdfjs.ts');
		const info = await pdfInfo(bytes).catch(() => null);
		if (!info) throw new Error(t().pdf.invalid);
		const blobId = await putBlob(id, new Blob([bytes as BlobPart], { type: 'application/pdf' }));
		const { newPdfContent } = await import('../pdf/model.ts');
		meta = await createFile('pdf', title, newPdfContent(blobId, 'pages' in info ? info.pages : 0), { ...extra, size: bytes.length }, id);
		if ('password' in info) warnings.push(t().pdf.passwordNote);
		return { meta, warnings };
	}
	if (unknown || ACCEPT.doc.includes(e)) {
		const id = uid();
		const { json, lossy } = await legacy(() => docFromFile(file, unknown ? '.txt' : e, id));
		if (lossy) warnings.push(e === '.doc' ? t().library.legacyLossy : t().doc.importLossy);
		meta = await createFile('doc', title, newDocContent(locale, json), extra, id);
		// Only .docx can be written back as-is (others would lose formatting on Ctrl+S).
		if (handle && e === '.docx') await setHandle(meta.id, handle);
	} else if (ACCEPT.sheet.includes(e)) {
		let content;
		const id = uid();
		if (e === '.xlsx' || e === '.xls') {
			const bytes = e === '.xls' ? await legacy(async () => xlsToXlsx(await file.arrayBuffer())) : await file.arrayBuffer();
			const res = await readXlsx(bytes, t().sheet.sheetName, (blob) => putBlob(id, blob));
			content = res.content;
			if (e === '.xls') warnings.push(t().library.xlsStyles);
			if (res.lost.length) warnings.push(t().sheet.importLossy(res.lost.map((l) => lostLabel(l)).join(', ')));
			if (res.chartsSimplified) warnings.push(t().chart.simplified);
		} else {
			const wb: Workbook = { sheets: [], active: '', styles: [{}] };
			const s = csvToSheet(wb, await file.text(), title.slice(0, 31) || t().sheet.sheetName(1), locale);
			wb.sheets.push(s);
			wb.active = s.id;
			content = toContent(wb);
		}
		meta = await createFile('sheet', title, content, extra, id);
		if (handle && e === '.xlsx') await setHandle(meta.id, handle);
	} else if (e === '.ppt') {
		const content = await legacy(async () => readPpt(await file.arrayBuffer()));
		warnings.push(t().library.legacyLossy);
		meta = await createFile('slides', title, content, extra);
	} else if (ACCEPT.slides.includes(e)) {
		const id = uid();
		const res = await readPptx(new Uint8Array(await file.arrayBuffer()), {
			putBlob: (data, mime) => putBlob(id, new Blob([data as BlobPart], { type: mime })),
			fontAvailable
		});
		if (res.lossy) warnings.push(t().slides.importLossy);
		if (res.fontsReplaced.length) warnings.push(t().slides.fontsReplaced(res.fontsReplaced.join(', ')));
		if (res.animsApprox) warnings.push(t().slides.importedAnims);
		meta = await createFile('slides', title, res.content, extra, id);
		if (handle) await setHandle(meta.id, handle);
	} else throw new Error(t().library.unsupported(file.name));
	return { meta, warnings };
}

/** Runs a legacy Office reader, turning its errors into messages for the user. */
async function legacy<T>(fn: () => Promise<T>): Promise<T> {
	try {
		return await fn();
	} catch (err) {
		const kind = (err as { kind?: string })?.kind;
		if (kind === 'encrypted') throw new Error(t().library.legacyEncrypted);
		if (kind === 'old') throw new Error(t().library.legacyOld);
		if (kind === 'invalid' || /Unsupported|password|encrypt|CFB|corrupt/i.test(String((err as Error)?.message))) throw new Error(t().library.legacyInvalid);
		throw err;
	}
}

function lostLabel(l: LostKind) {
	const s = t().sheet;
	return { images: s.lostImages, charts: s.lostCharts, validations: s.lostValidations, conditional: s.lostConditional }[l];
}

const fontCache = new Map<string, boolean>();
/** Installed-font check: text width with the family differs from every generic fallback. */
export function fontAvailable(family: string): boolean {
	if (/^(serif|sans-serif|monospace)$/.test(family)) return true;
	const hit = fontCache.get(family);
	if (hit !== undefined) return hit;
	const ctx = document.createElement('canvas').getContext('2d');
	if (!ctx) return true;
	const sample = 'mmmmmmmmmmlli WQ@#0123456789';
	let ok = false;
	for (const generic of ['monospace', 'serif', 'sans-serif']) {
		ctx.font = `72px ${generic}`;
		const a = ctx.measureText(sample).width;
		ctx.font = `72px "${family.replace(/"/g, '')}", ${generic}`;
		if (ctx.measureText(sample).width !== a) {
			ok = true;
			break;
		}
	}
	fontCache.set(family, ok);
	return ok;
}

/** Shows the open picker. Returns files with their handles when available. */
export async function pickFiles(): Promise<{ file: File; handle?: FileSystemFileHandle }[]> {
	if (typeof window.showOpenFilePicker === 'function') {
		try {
			const handles = await window.showOpenFilePicker({
				multiple: true,
				types: [
					{ description: t().library.allSupported, accept: { 'application/octet-stream': ACCEPT_ALL } },
					{ description: t().kind.doc, accept: { 'application/octet-stream': ACCEPT.doc } },
					{ description: t().kind.sheet, accept: { 'application/octet-stream': ACCEPT.sheet } },
					{ description: t().kind.slides, accept: { 'application/octet-stream': ACCEPT.slides } },
					{ description: t().kind.pdf, accept: { 'application/pdf': ACCEPT.pdf } },
					{ description: t().kind.md, accept: { 'text/markdown': ACCEPT.md } }
				]
			});
			return Promise.all(handles.map(async (h) => ({ file: await h.getFile(), handle: h })));
		} catch (e) {
			if ((e as DOMException)?.name === 'AbortError') return [];
		}
	}
	return new Promise((resolve) => {
		const input = document.createElement('input');
		input.type = 'file';
		input.multiple = true;
		input.accept = ACCEPT_ALL.join(',');
		input.onchange = () => resolve([...(input.files ?? [])].map((file) => ({ file })));
		input.oncancel = () => resolve([]);
		input.click();
	});
}
