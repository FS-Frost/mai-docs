// Markdown files (decided 2026-12-06): the source of truth is the text exactly as written — no conversion on open or
// save. Pasted images live in the `blobs` store and the text refers to them as ![alt](mai-blob:<id>).
export type MdContent = { v: 1; kind: 'md'; text: string };

export const newMdContent = (text = ''): MdContent => ({ v: 1, kind: 'md', text });

export const MAI_BLOB = 'mai-blob:';

/** Ids of the app images the text refers to, in order, without repeats. */
export function blobIdsIn(text: string): string[] {
	const out = new Set<string>();
	for (const m of text.matchAll(/mai-blob:([\w-]+)/g)) out.add(m[1]);
	return [...out];
}

/** Replaces every mai-blob:<id> with what `to(id)` returns (a path, a data: URL, an object URL…). */
export function mapBlobRefs(text: string, to: (id: string) => string | undefined): string {
	return text.replace(/mai-blob:([\w-]+)/g, (all, id: string) => to(id) ?? all);
}

/** Words and characters (Markdown markers are counted as typed, like other editors' plain text count). */
export function countWords(text: string) {
	const words = text.match(/[\p{L}\p{N}][\p{L}\p{N}'’_-]*/gu)?.length ?? 0;
	return { words, chars: [...text].length };
}

/** First lines of the text, without Markdown markers, for library thumbnails and version summaries. */
export function previewLines(text: string, max = 8): string[] {
	const out: string[] = [];
	let fence = false;
	for (const raw of text.split(/\r?\n/)) {
		if (/^\s*(```|~~~)/.test(raw)) {
			fence = !fence;
			continue;
		}
		const line = fence ? raw : raw.replace(/^\s{0,3}(#{1,6}\s+|>\s?|[-*+]\s+(\[[ xX]\]\s+)?|\d+[.)]\s+)/, '').replace(/[*_`~]+/g, '').replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1');
		if (line.trim()) out.push(line.trim());
		if (out.length >= max) break;
	}
	return out;
}
