// Data validation (pure), with Google Sheets' criteria: dropdown (items or from a range, optional chip colors),
// checkbox, number, date, text (contains, is email, is URL) and custom formula. Per rule: show a warning (red
// triangle on invalid cells) or reject the input. Formulas and list ranges are stored canonical (like Cell.f).
import { cellKey, keyCol, keyRow, type Range } from './addr.ts';
import { isErr, type Value } from './values.ts';

export type NumOp = 'between' | 'notBetween' | 'eq' | 'ne' | 'gt' | 'gte' | 'lt' | 'lte';
export type DateOp = 'valid' | 'eq' | 'before' | 'after' | 'onOrBefore' | 'onOrAfter' | 'between' | 'notBetween';
export type TextOp = 'contains' | 'notContains' | 'equals' | 'email' | 'url';

export type ValidationRule =
	| { kind: 'list'; items: string[]; colors?: Record<string, string>; chips?: boolean }
	| { kind: 'listRange'; range: string; colors?: Record<string, string>; chips?: boolean }
	| { kind: 'checkbox'; checked?: string; unchecked?: string }
	| { kind: 'number'; op: NumOp; a: number; b?: number }
	| { kind: 'date'; op: DateOp; a?: number; b?: number }
	| { kind: 'text'; op: TextOp; value?: string }
	| { kind: 'formula'; f: string };

export type Validation = { id: string; ranges: Range[]; rule: ValidationRule; reject: boolean; help?: string };

export const inRange = (g: Range, r: number, c: number) => r >= g.r1 && r <= g.r2 && c >= g.c1 && c <= g.c2;

/** Rule covering (r, c): the last added wins, like Sheets. */
export function validationAt(list: Validation[] | undefined, r: number, c: number): Validation | undefined {
	if (!list?.length) return undefined;
	for (let i = list.length - 1; i >= 0; i--) if (list[i].ranges.some((g) => inRange(g, r, c))) return list[i];
	return undefined;
}

const blank = (v: Value | undefined) => v === null || v === undefined || v === '';
const textOf = (v: Value | undefined) => (blank(v) ? '' : isErr(v) ? v.e : typeof v === 'boolean' ? (v ? 'TRUE' : 'FALSE') : String(v));
const same = (a: string, b: string) => a.trim().toLocaleLowerCase() === b.trim().toLocaleLowerCase();

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const URL_RE = /^(https?:\/\/|www\.)[^\s]+\.[^\s]+$/i;

function cmp(op: NumOp, x: number, a: number, b = a) {
	const lo = Math.min(a, b);
	const hi = Math.max(a, b);
	switch (op) {
		case 'between':
			return x >= lo && x <= hi;
		case 'notBetween':
			return x < lo || x > hi;
		case 'eq':
			return x === a;
		case 'ne':
			return x !== a;
		case 'gt':
			return x > a;
		case 'gte':
			return x >= a;
		case 'lt':
			return x < a;
		case 'lte':
			return x <= a;
	}
}

const DATE_OP: Record<Exclude<DateOp, 'valid'>, NumOp> = { eq: 'eq', before: 'lt', after: 'gt', onOrBefore: 'lte', onOrAfter: 'gte', between: 'between', notBetween: 'notBetween' };

export type CheckCtx = {
	/** Displayed text of the value (used for list comparisons, like Sheets compares what you see). */
	shown?: string;
	/** Values of a listRange rule. */
	listValues?: () => string[];
	/** Result of a custom formula evaluated at the cell. */
	evalFormula?: () => Value;
};

/** Is `v` valid for `rule`? Empty cells are always valid (Sheets' default "allow blank"). */
export function isValid(rule: ValidationRule, v: Value | undefined, ctx: CheckCtx = {}): boolean {
	if (blank(v)) return true;
	switch (rule.kind) {
		case 'list':
		case 'listRange': {
			const t = ctx.shown ?? textOf(v);
			const items = rule.kind === 'list' ? rule.items : (ctx.listValues?.() ?? []);
			return items.some((x) => same(x, t) || same(x, textOf(v)));
		}
		case 'checkbox':
			if (rule.checked === undefined && rule.unchecked === undefined) return typeof v === 'boolean';
			return same(textOf(v), rule.checked ?? 'TRUE') || same(textOf(v), rule.unchecked ?? 'FALSE');
		case 'number':
			return typeof v === 'number' && cmp(rule.op, v, rule.a, rule.b);
		case 'date':
			if (typeof v !== 'number') return false;
			return rule.op === 'valid' || rule.a === undefined ? true : cmp(DATE_OP[rule.op], Math.floor(v), rule.a, rule.b);
		case 'text': {
			const t = textOf(v);
			const q = rule.value ?? '';
			switch (rule.op) {
				case 'contains':
					return t.toLocaleLowerCase().includes(q.toLocaleLowerCase());
				case 'notContains':
					return !t.toLocaleLowerCase().includes(q.toLocaleLowerCase());
				case 'equals':
					return same(t, q);
				case 'email':
					return EMAIL.test(t.trim());
				case 'url':
					return URL_RE.test(t.trim());
			}
			return true;
		}
		case 'formula': {
			const r = ctx.evalFormula?.();
			return r === true || (typeof r === 'number' && r !== 0);
		}
	}
}

/** Value written when a checkbox is toggled. */
export function checkboxToggle(rule: Extract<ValidationRule, { kind: 'checkbox' }>, v: Value | undefined): Value {
	const on = rule.checked === undefined ? v === true : same(textOf(v), rule.checked);
	if (rule.checked === undefined && rule.unchecked === undefined) return !on;
	return on ? (rule.unchecked ?? '') : (rule.checked ?? 'TRUE');
}

export const isChecked = (rule: Extract<ValidationRule, { kind: 'checkbox' }>, v: Value | undefined) =>
	rule.checked === undefined ? v === true : same(textOf(v), rule.checked);

// ---------- A1 helpers ----------

/**
 * Groups single-cell entries (exceljs expands every validation into one entry per cell on read) into rectangles:
 * horizontal runs per row, then runs stacked over consecutive rows with the same columns.
 */
export function groupCells(keys: number[]): Range[] {
	const byRow = new Map<number, number[]>();
	for (const k of keys) {
		const r = keyRow(k);
		(byRow.get(r) ?? byRow.set(r, []).get(r)!).push(keyCol(k));
	}
	const runs: Range[] = [];
	for (const [r, cols] of [...byRow].sort((a, b) => a[0] - b[0])) {
		cols.sort((a, b) => a - b);
		let start = cols[0];
		for (let i = 1; i <= cols.length; i++) {
			if (i < cols.length && cols[i] === cols[i - 1] + 1) continue;
			runs.push({ r1: r, r2: r, c1: start, c2: cols[i - 1] });
			start = cols[i];
		}
	}
	const out: Range[] = [];
	for (const g of runs) {
		const above = out.find((o) => o.c1 === g.c1 && o.c2 === g.c2 && o.r2 === g.r1 - 1);
		if (above) above.r2 = g.r2;
		else out.push({ ...g });
	}
	return out;
}

export const cellsOf = (g: Range) => {
	const out: number[] = [];
	for (let r = g.r1; r <= g.r2; r++) for (let c = g.c1; c <= g.c2; c++) out.push(cellKey(r, c));
	return out;
};

/** Default chip colors for dropdown items (soft fills that work in light and dark themes; text stays dark). */
export const CHIP_COLORS = ['#e8eaed', '#c6dafc', '#b7e1cd', '#fce8b2', '#f4c7c3', '#e1d5f5', '#c9eef0', '#fde2cf'];
