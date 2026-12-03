// F4 while editing a formula (Excel / Google Sheets): cycles the reference at the caret, or every reference in the
// selection, through A1 → $A$1 → A$1 → $A1 → A1. A range changes both ends together (from the first end's state);
// whole columns (A:B) and rows (1:3) toggle between relative and absolute. Text in quotes is never touched.

type Ref = { start: number; end: number; text: string };

const CELL = /^(\$?)([A-Za-z]{1,3})(\$?)(\d{1,7})$/;
// Longest first: cell range, single cell, column range, row range.
const REF = /(\$?[A-Za-z]{1,3}\$?\d{1,7})(?::(\$?[A-Za-z]{1,3}\$?\d{1,7}))?|(\$?[A-Za-z]{1,3}):(\$?[A-Za-z]{1,3})|(\$?\d{1,7}):(\$?\d{1,7})/y;
const WORD = /[A-Za-z0-9_.$À-ɏ]/;

/** References in a formula text (positions in `text`). */
export function findRefs(text: string): Ref[] {
	const out: Ref[] = [];
	let i = 0;
	while (i < text.length) {
		const ch = text[i];
		if (ch === '"' || ch === "'") {
			// Skip quoted text / quoted sheet name (doubled quotes escape).
			let j = i + 1;
			while (j < text.length && !(text[j] === ch && text[j + 1] !== ch)) j += text[j] === ch ? 2 : 1;
			i = j + 1;
			continue;
		}
		if (i > 0 && WORD.test(text[i - 1]) && text[i - 1] !== '$') {
			i++;
			continue;
		}
		REF.lastIndex = i;
		const m = REF.exec(text);
		// Not a reference when glued to a name, a function call or a sheet prefix (LOG10(, Hoja1!).
		if (m && !/[A-Za-z0-9_(!À-ɏ]/.test(text[i + m[0].length] ?? '')) {
			out.push({ start: i, end: i + m[0].length, text: m[0] });
			i += m[0].length;
			continue;
		}
		i++;
	}
	return out;
}

type Mode = 0 | 1 | 2 | 3; // A1, $A$1, A$1, $A1
const NEXT: Record<Mode, Mode> = { 0: 1, 1: 2, 2: 3, 3: 0 };

function modeOf(cell: string): Mode {
	const m = CELL.exec(cell)!;
	return m[1] && m[3] ? 1 : m[3] ? 2 : m[1] ? 3 : 0;
}

function setMode(cell: string, mode: Mode) {
	const m = CELL.exec(cell)!;
	return `${mode === 1 || mode === 3 ? '$' : ''}${m[2]}${mode === 1 || mode === 2 ? '$' : ''}${m[4]}`;
}

/** Next form of one reference (single cell, range, whole columns or rows). */
export function cycleRef(ref: string): string {
	const [a, b] = ref.split(':');
	if (CELL.test(a)) {
		const mode = NEXT[modeOf(a)];
		return b ? `${setMode(a, mode)}:${setMode(b, mode)}` : setMode(a, mode);
	}
	// Whole columns or rows: relative ↔ absolute.
	const abs = !a.startsWith('$');
	const fix = (p: string) => (abs ? `$${p.replace(/^\$/, '')}` : p.replace(/^\$/, ''));
	return `${fix(a)}:${fix(b)}`;
}

/**
 * Applies F4 to `text` with the selection [from, to]. No selection: the reference containing the caret or ending
 * right before it. Returns the new text and selection (caret after the reference, or the changed span selected),
 * or null when there is no reference there.
 */
export function toggleAbsolute(text: string, from: number, to = from): { text: string; from: number; to: number } | null {
	const refs = findRefs(text);
	const hit = from === to ? refs.filter((r) => from >= r.start && from <= r.end).slice(-1) : refs.filter((r) => r.end > from && r.start < to);
	if (!hit.length) return null;
	let out = text;
	let shift = 0;
	let first = -1;
	let last = -1;
	for (const r of hit) {
		const next = cycleRef(r.text);
		const s = r.start + shift;
		out = out.slice(0, s) + next + out.slice(s + r.text.length);
		shift += next.length - r.text.length;
		if (first < 0) first = s;
		last = s + next.length;
	}
	return from === to ? { text: out, from: last, to: last } : { text: out, from: Math.min(from, first), to: Math.max(to + shift, last) };
}
