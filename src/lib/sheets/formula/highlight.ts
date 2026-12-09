// Formula text as typed (either UI language) → segments to draw, with each distinct cell reference in its own color
// (Google Sheets style; a repeated reference keeps its color), and the references with their ranges so the grid
// can outline them in the same colors. Pure.
import { parseRefText, type Range } from '../addr.ts';

export const REF_COLORS = ['#3b82f6', '#e8590c', '#2f9e44', '#ae3ec9', '#d6a100', '#0c8599', '#e03131', '#5c7cfa'];

export type Seg = { text: string; color?: string };
export type FormulaRef = { key: string; sheet?: string; range: Range; color: string; from: number; to: number };

const SHEET_WORD = /^[A-Za-z_À-ɏ][A-Za-z0-9_.À-ɏ]*!/;
const REF = /^(\$?[A-Za-z]{1,3}\$?\d+(?::\$?[A-Za-z]{1,3}\$?\d+)?|\$?[A-Za-z]{1,3}:\$?[A-Za-z]{1,3}|\$?\d+:\$?\d+)/;
const WORDCH = /[A-Za-z0-9_.$À-ɏ]/;
// Free text (assistant chat): only upper-case cells and cell ranges, so "mp3" or "10:30" are not references.
const PROSE_REF = /^(\$?[A-Z]{1,3}\$?\d+(?::\$?[A-Z]{1,3}\$?\d+)?)/;

/**
 * `text` without the leading "=" is scanned; returns segments covering the whole text and the references found.
 * `prose`: free text (the assistant chat) — no "=" needed, double quotes are ordinary characters, an apostrophe
 * only starts a sheet name when it is closed and followed by "!", and only upper-case cell references count.
 */
export function highlightFormula(text: string, prose = false): { segs: Seg[]; refs: FormulaRef[] } {
	const segs: Seg[] = [];
	const refs: FormulaRef[] = [];
	const colors = new Map<string, string>();
	let plain = '';
	const flush = () => {
		if (plain) segs.push({ text: plain });
		plain = '';
	};
	if (!prose && !text.startsWith('=')) return { segs: [{ text }], refs };
	let i = prose ? 0 : 1;
	plain = text.slice(0, i);
	while (i < text.length) {
		const ch = text[i];
		// Strings: copied as they are.
		if (ch === '"' && !prose) {
			let j = i + 1;
			while (j < text.length && !(text[j] === '"' && text[j + 1] !== '"')) j += text[j] === '"' ? 2 : 1;
			plain += text.slice(i, j + 1);
			i = j + 1;
			continue;
		}
		const prev = text[i - 1];
		const atStart = !WORDCH.test(prev ?? '') && prev !== "'";
		let sheet: string | undefined;
		let head = 0;
		if (ch === "'") {
			// Quoted sheet name: a reference only when followed by "!".
			let j = i + 1;
			while (j < text.length && !(text[j] === "'" && text[j + 1] !== "'")) j += text[j] === "'" ? 2 : 1;
			if (text[j + 1] === '!') {
				sheet = text.slice(i + 1, j).replace(/''/g, "'");
				head = j + 2 - i;
			} else if (prose) {
				plain += ch;
				i++;
				continue;
			} else {
				plain += text.slice(i, j + 1);
				i = j + 1;
				continue;
			}
		} else if (atStart) {
			const m = SHEET_WORD.exec(text.slice(i));
			if (m) {
				sheet = m[0].slice(0, -1);
				head = m[0].length;
			}
		}
		if (sheet !== undefined || atStart) {
			const m = (prose ? PROSE_REF : REF).exec(text.slice(i + head));
			const end = m ? i + head + m[0].length : 0;
			const after = m ? text[end] : undefined;
			const range = m ? parseRefText(m[0]) : null;
			// Not a reference when glued to more name characters or called like a function (LOG10( , A1B).
			if (m && range && !(after && (WORDCH.test(after) || after === '(' || after === '!'))) {
				const key = `${sheet?.toLowerCase() ?? ''}!${m[0].replace(/\$/g, '').toUpperCase()}`;
				let color = colors.get(key);
				if (!color) {
					color = REF_COLORS[colors.size % REF_COLORS.length];
					colors.set(key, color);
				}
				flush();
				segs.push({ text: text.slice(i, end), color });
				refs.push({ key, sheet, range, color, from: i, to: end });
				i = end;
				continue;
			}
		}
		// Anything else: a whole word at once (so "SUMA1" is not split), or one character.
		const w = /^[A-Za-z0-9_.$À-ɏ]+/.exec(text.slice(i));
		const n = w ? w[0].length : 1;
		plain += text.slice(i, i + n);
		i += n;
	}
	flush();
	return { segs, refs };
}
