// Conditional formatting (pure), like Google Sheets: "single color" rules (a condition + a style) and color scales
// (2 or 3 points). Rules are kept in priority order; the first rule that applies to a cell wins (Sheets).
// Custom formulas are canonical and relative to the first range's top-left, like validation rules.
import type { Range } from './addr.ts';
import { isErr, type Value } from './values.ts';
import type { NumOp } from './validation.ts';

export type CfStyle = { fill?: string; color?: string; bold?: boolean; italic?: boolean; underline?: boolean; strike?: boolean };
export type TextCondOp = 'contains' | 'notContains' | 'startsWith' | 'endsWith' | 'equals';
export type DateWhen = 'today' | 'tomorrow' | 'yesterday' | 'pastWeek' | 'pastMonth' | 'pastYear' | 'exact';

export type CfCond =
	| { kind: 'empty' }
	| { kind: 'notEmpty' }
	| { kind: 'text'; op: TextCondOp; value: string }
	| { kind: 'date'; op: 'is' | 'before' | 'after'; when: DateWhen; value?: number }
	| { kind: 'number'; op: NumOp; a: number; b?: number }
	| { kind: 'formula'; f: string };

export type ScalePoint = { kind: 'min' | 'max' | 'number' | 'percent' | 'percentile'; value?: number; color: string };

export type CfRule =
	| { id: string; ranges: Range[]; type: 'single'; cond: CfCond; style: CfStyle }
	| { id: string; ranges: Range[]; type: 'scale'; min: ScalePoint; mid?: ScalePoint; max: ScalePoint };

export const inRanges = (ranges: Range[], r: number, c: number) => ranges.some((g) => r >= g.r1 && r <= g.r2 && c >= g.c1 && c <= g.c2);

const blank = (v: Value | undefined) => v === null || v === undefined || v === '';
const low = (s: string) => s.toLocaleLowerCase();

function cmp(op: NumOp, x: number, a: number, b = a) {
	const lo = Math.min(a, b);
	const hi = Math.max(a, b);
	return op === 'between' ? x >= lo && x <= hi : op === 'notBetween' ? x < lo || x > hi : op === 'eq' ? x === a : op === 'ne' ? x !== a : op === 'gt' ? x > a : op === 'gte' ? x >= a : op === 'lt' ? x < a : x <= a;
}

/** Date window of a relative condition, as serial day numbers [from, to] (inclusive), given today's serial. */
export function dateWindow(when: DateWhen, today: number, exact?: number): [number, number] {
	switch (when) {
		case 'today':
			return [today, today];
		case 'tomorrow':
			return [today + 1, today + 1];
		case 'yesterday':
			return [today - 1, today - 1];
		case 'pastWeek':
			return [today - 7, today];
		case 'pastMonth':
			return [today - 30, today];
		case 'pastYear':
			return [today - 365, today];
		case 'exact':
			return [exact ?? today, exact ?? today];
	}
}

export type CondCtx = { shown: string; today: number; evalFormula?: () => Value };

/** Does `v` (displayed as ctx.shown) meet the condition? */
export function condMatches(cond: CfCond, v: Value | undefined, ctx: CondCtx): boolean {
	switch (cond.kind) {
		case 'empty':
			return blank(v);
		case 'notEmpty':
			return !blank(v);
		case 'text': {
			if (blank(v)) return false;
			const t = low(ctx.shown);
			const q = low(cond.value);
			return cond.op === 'contains' ? t.includes(q) : cond.op === 'notContains' ? !t.includes(q) : cond.op === 'startsWith' ? t.startsWith(q) : cond.op === 'endsWith' ? t.endsWith(q) : t === q;
		}
		case 'date': {
			if (typeof v !== 'number') return false;
			const d = Math.floor(v);
			const [from, to] = dateWindow(cond.when, ctx.today, cond.value);
			return cond.op === 'is' ? d >= from && d <= to : cond.op === 'before' ? d < from : d > to;
		}
		case 'number':
			return typeof v === 'number' && cmp(cond.op, v, cond.a, cond.b);
		case 'formula': {
			const r = ctx.evalFormula?.();
			return r === true || (typeof r === 'number' && r !== 0);
		}
	}
}

// ---------- Color scales ----------

const hex = (c: string) => {
	const m = /^#?([0-9a-f]{6})$/i.exec(c.trim());
	const n = m ? parseInt(m[1], 16) : 0xffffff;
	return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
const toHex = (rgb: number[]) => `#${rgb.map((x) => Math.round(Math.max(0, Math.min(255, x))).toString(16).padStart(2, '0')).join('')}`;
export const mix = (a: string, b: string, t: number) => {
	const x = hex(a);
	const y = hex(b);
	return toHex(x.map((v, i) => v + (y[i] - v) * t));
};

function percentile(sorted: number[], p: number) {
	if (!sorted.length) return 0;
	const i = (sorted.length - 1) * Math.max(0, Math.min(1, p / 100));
	const lo = Math.floor(i);
	return sorted[lo] + (sorted[Math.min(sorted.length - 1, lo + 1)] - sorted[lo]) * (i - lo);
}

/** Value of a scale point over the sorted numbers of the rule's ranges. */
export function pointValue(p: ScalePoint, sorted: number[]): number {
	const min = sorted[0] ?? 0;
	const max = sorted[sorted.length - 1] ?? 0;
	switch (p.kind) {
		case 'min':
			return min;
		case 'max':
			return max;
		case 'number':
			return p.value ?? 0;
		case 'percent':
			return min + ((max - min) * (p.value ?? 0)) / 100;
		case 'percentile':
			return percentile(sorted, p.value ?? 50);
	}
}

/** Fill color of `x` on the scale, or undefined outside numbers. */
export function scaleColor(rule: Extract<CfRule, { type: 'scale' }>, x: Value | undefined, sorted: number[]): string | undefined {
	if (typeof x !== 'number' || !sorted.length) return undefined;
	const lo = pointValue(rule.min, sorted);
	const hi = pointValue(rule.max, sorted);
	const at = (a: number, b: number) => (b === a ? 0 : Math.max(0, Math.min(1, (x - a) / (b - a))));
	if (rule.mid) {
		const mid = pointValue(rule.mid, sorted);
		return x <= mid ? mix(rule.min.color, rule.mid.color, at(lo, mid)) : mix(rule.mid.color, rule.max.color, at(mid, hi));
	}
	return mix(rule.min.color, rule.max.color, at(lo, hi));
}

/** Sorted numeric values of a set of ranges (for color scales). */
export function numbersIn(ranges: Range[], value: (r: number, c: number) => Value | undefined, maxCells = 200_000): number[] {
	const out: number[] = [];
	let n = 0;
	for (const g of ranges)
		for (let r = g.r1; r <= g.r2; r++)
			for (let c = g.c1; c <= g.c2; c++) {
				if (++n > maxCells) return out.sort((a, b) => a - b);
				const v = value(r, c);
				if (typeof v === 'number' && !isErr(v)) out.push(v);
			}
	return out.sort((a, b) => a - b);
}

/** Preset scales (Sheets' defaults): white → green, green → white, red → yellow → green… */
export const SCALE_PRESETS: { min: string; mid?: string; max: string }[] = [
	{ min: '#ffffff', max: '#57bb8a' },
	{ min: '#57bb8a', max: '#ffffff' },
	{ min: '#e67c73', mid: '#ffd666', max: '#57bb8a' },
	{ min: '#57bb8a', mid: '#ffd666', max: '#e67c73' },
	{ min: '#ffffff', max: '#e67c73' },
	{ min: '#ffffff', max: '#7baaf7' }
];

/** Default style of a new single-color rule (Sheets' light green with dark green text). */
export const DEFAULT_CF_STYLE: CfStyle = { fill: '#b7e1cd', color: '#0b8043' };
