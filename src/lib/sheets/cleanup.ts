// Data cleanup (pure), like Google Sheets' Data → Data cleanup: remove duplicates, split text to columns, trim spaces.
import { isErr, type Value } from './values.ts';

/** Comparison key of a value: numbers/booleans by value, text case-insensitive (like Sheets and Excel). */
export function valueKey(v: Value | undefined): string {
	if (v === null || v === undefined || v === '') return '';
	if (typeof v === 'number') return `n:${v}`;
	if (typeof v === 'boolean') return `b:${v}`;
	if (isErr(v)) return `e:${v.e}`;
	return `s:${v.toLocaleLowerCase()}`;
}

/** Row offsets (within `rows`) that repeat an earlier row on the compared columns. The first occurrence stays. */
export function duplicateRows(rows: (Value | undefined)[][]): number[] {
	const seen = new Set<string>();
	const out: number[] = [];
	rows.forEach((row, i) => {
		const k = JSON.stringify(row.map(valueKey));
		if (seen.has(k)) out.push(i);
		else seen.add(k);
	});
	return out;
}

export const SEPARATORS = [',', ';', '.', ' ', '\t'] as const;
export type Separator = (typeof SEPARATORS)[number] | 'auto' | { custom: string };

/** Separator that appears in most of the texts (ties: the order of SEPARATORS). */
export function detectSeparator(texts: string[]): string {
	let best: string = ',';
	let bestN = -1;
	for (const sep of [',', ';', '\t', '|', ' ', '.']) {
		const n = texts.filter((t) => t.includes(sep)).length;
		if (n > bestN) {
			best = sep;
			bestN = n;
		}
	}
	return bestN > 0 ? best : ',';
}

export function resolveSeparator(sep: Separator, texts: string[]): string {
	if (sep === 'auto') return detectSeparator(texts);
	return typeof sep === 'string' ? sep : sep.custom;
}

/** Splits one text; parts are trimmed (Sheets drops the space after ", "). Empty separator = no split. */
export function splitText(text: string, sep: string): string[] {
	if (!sep || !text.includes(sep)) return [text];
	return text.split(sep).map((p) => (sep === ' ' ? p : p.trim()));
}

/** Trim spaces at both ends and collapse repeated inner spaces (Sheets' "Trim whitespace"). */
export const trimSpaces = (s: string) => s.replace(/[ \t ]+/g, ' ').trim();
