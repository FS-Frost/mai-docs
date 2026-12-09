// What a user typed into a cell → stored cell content. Numbers/dates follow the UI locale
// (es: "1,5", "31/1/2024"; en: "1.5", "1/31/2024"). Formulas are locale-independent.
import { parseValue } from 'numfmt';
import type { Locale } from '../i18n/detect.ts';
import { formatForId } from './format.ts';
import { DATE_RESULT, DATETIME_RESULT, isKnownFunction } from './formula/functions.ts';
import { fromCanonical, toCanonical } from './formula/locale.ts';
import { tryParse } from './formula/parse.ts';
import { DATE_FMT, DATETIME_FMT } from './format.ts';
import type { Value } from './values.ts';

export type Parsed = { v?: Value; f?: string; numFmt?: string };

/** True when a number format shows a percentage (a `%` outside quoted text). */
export const isPercentFmt = (fmt?: string) => !!fmt && fmt.replace(/"[^"]*"/g, '').replace(/\\./g, '').includes('%');

/**
 * `opts.paste`: pasted text keeps its plain numbers; typed input in a percent cell uses Excel's automatic percent
 * entry (60 → 60 %, 0,6 → 60 %).
 */
export function parseInput(text: string, locale: Locale, currentFmt?: string, opts?: { paste?: boolean }): Parsed {
	if (text === '') return { v: null };
	if (text.startsWith("'")) return { v: text.slice(1) };
	if (text.startsWith('=') && text.length > 1) {
		// Typed in the UI language (es: SUMA(A1;B1)*1,5) → canonical (SUM(A1,B1)*1.5). Text that cannot be read is
		// kept exactly as typed (the cell shows #ERROR! and the user sees their own text to fix it).
		let typed = text.slice(1).trim();
		let canonical = toCanonical(typed, locale, isKnownFunction);
		let ast = tryParse(canonical);
		if (!ast) {
			// Like Google Sheets: Enter closes what was left open ("=SUM(A1:A3" → "=SUM(A1:A3)").
			const closed = autoClose(typed);
			const c2 = closed === typed ? null : toCanonical(closed, locale, isKnownFunction);
			const a2 = c2 ? tryParse(c2) : null;
			if (a2) [typed, canonical, ast] = [closed, c2!, a2];
		}
		const f = ast ? canonical : typed;
		const out: Parsed = { f };
		if (ast && ast.t === 'fn' && !currentFmt) {
			if (DATE_RESULT.has(ast.name)) out.numFmt = DATE_FMT[locale];
			else if (DATETIME_RESULT.has(ast.name)) out.numFmt = DATETIME_FMT[locale];
		}
		return out;
	}
	if (currentFmt === '@') return { v: text };
	const up = text.trim().toUpperCase();
	if (up === 'TRUE' || (locale === 'es' && up === 'VERDADERO')) return { v: true };
	if (up === 'FALSE' || (locale === 'es' && up === 'FALSO')) return { v: false };
	const p = parseValue(text.trim(), { locale });
	if (p && typeof p.value === 'number' && Number.isFinite(p.value)) {
		const numFmt = currentFmt ? undefined : formatForId(p.formatId, locale);
		let v = p.value;
		// Plain numbers (no %, date or currency typed) in a percent cell: |n| >= 1 is the percentage itself.
		const plain = p.formatId === undefined || (p.formatId >= 1 && p.formatId <= 4);
		if (!opts?.paste && plain && isPercentFmt(currentFmt) && Math.abs(v) >= 1) v = Number((v / 100).toPrecision(15));
		return numFmt ? { v, numFmt } : { v };
	}
	return { v: text };
}

/**
 * Closes what a formula left open at its end: an unterminated "string", then the open ( and { in reverse order.
 * Quoted sheet names ('My sheet'!A1) are skipped. Returns the text unchanged when nothing is open or when a closer
 * appears without its opener (that is a real error, not a missing end). The caller keeps the result only if it parses.
 */
export function autoClose(f: string): string {
	const stack: string[] = [];
	let i = 0;
	while (i < f.length) {
		const ch = f[i];
		if (ch === '"' || ch === "'") {
			// Strings and quoted sheet names; a doubled quote is an escaped quote.
			let j = i + 1;
			for (;;) {
				if (j >= f.length) return ch === '"' ? autoClose(f + '"') : f;
				if (f[j] === ch) {
					if (f[j + 1] === ch) j += 2;
					else break;
				} else j++;
			}
			i = j + 1;
			continue;
		}
		if (ch === '(' || ch === '{') stack.push(ch === '(' ? ')' : '}');
		else if (ch === ')' || ch === '}') {
			if (stack.pop() !== ch) return f;
		}
		i++;
	}
	return stack.length ? f + stack.reverse().join('') : f;
}

/** Text shown in the editor for a cell (formulas with '=', numbers in locale form without grouping). */
export function editText(cell: { v?: Value; f?: string } | undefined, locale: Locale, numFmt?: string, displayed?: string): string {
	if (!cell) return '';
	if (cell.f) return `=${tryParse(cell.f) ? fromCanonical(cell.f, locale) : cell.f}`;
	const v = cell.v;
	if (v === null || v === undefined) return '';
	if (typeof v === 'boolean') return v ? 'TRUE' : 'FALSE';
	if (typeof v === 'object') return v.e;
	if (typeof v === 'number') {
		// Dates/percents are edited as displayed (so re-parsing keeps them).
		if (displayed !== undefined && numFmt && (/[dmyhs]/i.test(numFmt.replace(/"[^"]*"/g, '')) || numFmt.includes('%'))) return displayed;
		const s = String(Number(v.toPrecision(15)));
		return locale === 'es' ? s.replace('.', ',') : s;
	}
	if (numFmt !== '@' && (v.startsWith('=') || (parseValue(v, { locale }) != null && v.trim() !== ''))) return `'${v}`;
	return v;
}
