// Formula typing help, pure: suggestions for the word at the caret (functions with their summary, sheet names)
// and the function call around the caret with its documented arguments (the help card). Names and separators
// follow the UI language.
import type { Locale } from '../../i18n/detect.ts';
import { callAt } from './signatures.ts';
import { FN_ES, fnCanonical } from './locale.ts';
import { flatKey, type DocIndex, type FnEntry } from './docs/index.ts';
import type { ArgDoc } from './docs/types.ts';

export type Suggestion = { kind: 'fn' | 'sheet'; label: string; insert: string; summary?: string };
export type SuggestResult = { from: number; to: number; items: Suggestion[] };

const strip = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase();
/** Name of a documented function in the UI language. */
export const displayName = (e: FnEntry, locale: Locale) => (locale === 'es' ? (FN_ES[e.name] ?? FN_ES[flatKey(e.name)] ?? e.name) : e.name);
const quoteSheet = (name: string) => (/^[A-Za-z_À-ɏ][A-Za-z0-9_À-ɏ]*$/.test(name) && !/^[A-Za-z]{1,3}\d+$/.test(name) ? name : `'${name.replace(/'/g, "''")}'`);

/** Suggestions for the word ending at the caret, or null when there is nothing to suggest. */
export function suggest(text: string, caret: number, locale: Locale, docs: DocIndex | null, fnNames: string[], sheets: string[], max = 8): SuggestResult | null {
	if (!text.startsWith('=') || caret < 1) return null;
	// Not inside a string.
	let quotes = 0;
	for (let i = 0; i < caret; i++) if (text[i] === '"') quotes++;
	if (quotes % 2) return null;
	const before = text.slice(0, caret);
	const m = /(?:'([^']*)|([A-Za-zÀ-ɏ_][A-Za-z0-9_.À-ɏ]*))$/.exec(before);
	if (!m) return null;
	const from = caret - m[0].length;
	const prev = text[from - 1] ?? '';
	if (from > 1 && !/[=(,;+\-*/^&<>:\s{]/.test(prev)) return null;
	// Right after ":" it is the end of a range (B:B, A1:C5, 2:4), never a function (=SUM(B:B + Enter gave B:BASE()).
	if (prev === ':') return null;
	// Do not suggest in the middle of a word or right before "(" / "!".
	const next = text[caret] ?? '';
	if (/[A-Za-z0-9_.À-ɏ(!]/.test(next)) return null;
	const q = strip(m[1] ?? m[2] ?? '');
	const quoted = m[1] !== undefined;
	const items: Suggestion[] = [];
	for (const s of sheets) {
		if (q && strip(s).startsWith(q)) items.push({ kind: 'sheet', label: s, insert: `${quoteSheet(s)}!` });
	}
	if (!quoted && q) {
		const entries = docs ? [...docs.values()].map((e) => ({ label: displayName(e, locale), summary: locale === 'es' ? e.doc[1] : e.doc[0] })) : fnNames.map((label) => ({ label, summary: undefined }));
		const starts = entries.filter((e) => strip(e.label).startsWith(q)).sort((a, b) => a.label.length - b.label.length || a.label.localeCompare(b.label));
		const contains = entries.filter((e) => !strip(e.label).startsWith(q) && strip(e.label).includes(q)).sort((a, b) => a.label.localeCompare(b.label));
		for (const e of [...starts, ...contains]) items.push({ kind: 'fn', label: e.label, insert: `${e.label}(`, summary: e.summary });
	}
	// A cell reference already typed (B2, AB10): only function names with digits that continue it (LOG1 → LOG10).
	const isCell = !quoted && /^[A-Z]{1,3}\d+$/.test(q);
	const kept = isCell ? items.filter((i) => i.kind === 'fn' && /\d/.test(i.label) && strip(i.label).startsWith(q)) : items;
	const list = kept.slice(0, max);
	// The only suggestion is exactly what was typed: nothing to add.
	if (!list.length || (list.length === 1 && strip(list[0].label) === q && list[0].kind === 'fn')) return null;
	return { from, to: caret, items: list };
}

/** Text after accepting a suggestion, and where the caret goes. */
export function applySuggestion(text: string, r: SuggestResult, s: Suggestion): { text: string; caret: number } {
	const out = text.slice(0, r.from) + s.insert + text.slice(r.to);
	return { text: out, caret: r.from + s.insert.length };
}

export type CallHelp = { name: string; entry: FnEntry | null; args: ArgDoc[]; current: number; summary: string; example: string };

/**
 * The function call around the caret with its docs; `current` = index into `args` of the argument being typed
 * (repeatable arguments cycle through their group, like Sheets).
 */
export function callHelp(text: string, caret: number, locale: Locale, docs: DocIndex | null, isKnown: (n: string) => boolean): CallHelp | null {
	if (!text.startsWith('=')) return null;
	const call = callAt(text, caret, locale === 'es' ? ';' : ',');
	if (!call) return null;
	const canonical = fnCanonical(call.name, locale, isKnown);
	const entry = docs?.get(flatKey(canonical)) ?? null;
	if (!entry) return { name: call.name, entry: null, args: [], current: -1, summary: '', example: '' };
	const args = entry.doc[3];
	return { name: displayName(entry, locale), entry, args, current: argIndex(args, call.arg), summary: locale === 'es' ? entry.doc[1] : entry.doc[0], example: entry.doc[2] };
}

/** Which documented argument the n-th typed argument corresponds to (repeating groups start at the "+" one). */
export function argIndex(args: ArgDoc[], n: number): number {
	if (!args.length) return -1;
	if (n < args.length) return n;
	const rep = args.findIndex((a) => a[4]?.includes('+'));
	if (rep < 0) return args.length - 1;
	const group = args.length - rep;
	return rep + ((n - rep) % group);
}
