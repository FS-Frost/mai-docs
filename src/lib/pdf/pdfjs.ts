// pdf.js loaded on demand (browser only). The worker is a Vite asset, so it is precached with the rest of the app
// and PDFs open offline.
import type { FieldValues } from './model.ts';

type PdfJs = typeof import('pdfjs-dist');
let lib: Promise<PdfJs> | null = null;

export function pdfjs(): Promise<PdfJs> {
	return (lib ??= Promise.all([import('pdfjs-dist'), import('pdfjs-dist/build/pdf.worker.min.mjs?url')]).then(([m, w]) => {
		m.GlobalWorkerOptions.workerSrc = w.default;
		return m;
	}));
}

/** Opens a PDF; close() frees the worker side. */
export async function openPdf(data: Uint8Array, password?: string) {
	const m = await pdfjs();
	// pdf.js transfers the buffer to its worker: give it a copy.
	const task = m.getDocument({ data: data.slice(), password, enableXfa: false });
	const doc = await task.promise;
	return Object.assign(doc, { close: () => task.destroy() });
}

/** Page count, and whether the file needs a password (checked when importing). */
export async function pdfInfo(data: Uint8Array): Promise<{ pages: number } | { password: true }> {
	try {
		const doc = await openPdf(data);
		const pages = doc.numPages;
		await doc.close();
		return { pages };
	} catch (e) {
		if ((e as { name?: string })?.name === 'PasswordException') return { password: true };
		throw e;
	}
}

/** Writes form values into the PDF with pdf.js (keeps the original structure; incremental update). */
export async function fillForms(bytes: Uint8Array, fields: FieldValues): Promise<Uint8Array> {
	const doc = await openPdf(bytes);
	try {
		for (const [id, v] of Object.entries(fields)) doc.annotationStorage.setValue(id, v);
		return await doc.saveDocument();
	} finally {
		await doc.close();
	}
}

/** First page as a PNG data URL (library thumbnails), cached per blob. */
const thumbs = new Map<string, Promise<string>>();
export function pdfThumb(key: string, data: () => Promise<Uint8Array | null>, width = 240): Promise<string> {
	let p = thumbs.get(key);
	if (!p) {
		p = (async () => {
			const bytes = await data();
			if (!bytes) return '';
			const doc = await openPdf(bytes);
			try {
				const page = await doc.getPage(1);
				const vp0 = page.getViewport({ scale: 1 });
				const vp = page.getViewport({ scale: width / vp0.width });
				const canvas = document.createElement('canvas');
				canvas.width = Math.round(vp.width);
				canvas.height = Math.round(vp.height);
				await page.render({ canvas, viewport: vp }).promise;
				return canvas.toDataURL('image/png');
			} finally {
				await doc.close();
			}
		})().catch(() => '');
		thumbs.set(key, p);
	}
	return p;
}
