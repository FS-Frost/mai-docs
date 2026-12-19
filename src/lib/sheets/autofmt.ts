// Automatic number format of a formula result (decided 2026-12-19, like Google Sheets): a formula cell without its
// own number format is shown with the format of its first referenced cell that has one — only for formulas that
// keep the unit (a reference, + / −, SUM, AVERAGE, MIN, MAX, ROUND…, value-returning lookups and conditionals).
// Pure: the caller gives `fmtIn` = first number format found in a range (its own effective formats included).
import type { Node, RefEnd } from './formula/ast.ts';
import { resolveFn } from './formula/functions.ts';
import { isDateFmt } from './format.ts';

export type RangeRef = { sheet?: string; r1: number; c1: number; r2: number; c2: number; wholeRows: boolean; wholeCols: boolean };
/** First number format (not General) of the cells of a range, scanned row by row; undefined when none. */
export type FmtIn = (range: RangeRef) => string | undefined;

/** Functions whose result has the unit of all their arguments (the first argument with a format wins). */
const ALL_ARGS = new Set(['SUM', 'AVERAGE', 'AVERAGEA', 'MIN', 'MAX', 'MINA', 'MAXA', 'MEDIAN', 'MODE', 'MODESNGL', 'MODEMULT']);
/** Functions whose result has the unit of one argument (index of that argument, in order of preference). */
const ONE_ARG: Record<string, number[]> = {
	ABS: [0],
	ROUND: [0],
	ROUNDUP: [0],
	ROUNDDOWN: [0],
	MROUND: [0],
	TRUNC: [0],
	INT: [0],
	FLOOR: [0],
	FLOORMATH: [0],
	FLOORPRECISE: [0],
	CEILING: [0],
	CEILINGMATH: [0],
	CEILINGPRECISE: [0],
	LARGE: [0],
	SMALL: [0],
	PERCENTILE: [0],
	PERCENTILEINC: [0],
	PERCENTILEEXC: [0],
	QUARTILE: [0],
	QUARTILEINC: [0],
	QUARTILEEXC: [0],
	SUMIF: [2, 0],
	AVERAGEIF: [2, 0],
	SUMIFS: [0],
	AVERAGEIFS: [0],
	MINIFS: [0],
	MAXIFS: [0],
	IF: [1, 2],
	IFS: [1, 3, 5, 7],
	IFERROR: [0, 1],
	IFNA: [0, 1],
	VLOOKUP: [1],
	HLOOKUP: [1],
	XLOOKUP: [2],
	LOOKUP: [2, 1],
	INDEX: [0],
	CHOOSE: [1, 2, 3, 4, 5, 6],
	SUBTOTAL: [1, 2, 3],
	SINGLE: [0],
	ANCHORARRAY: [0],
	FILTER: [0],
	SORT: [0],
	SORTBY: [0],
	UNIQUE: [0],
	TRANSPOSE: [0]
};

const MAX_COL = 16_383;
const MAX_ROW = 1_048_575;

export function refRange(n: Node & { t: 'ref' }): RangeRef {
	const a: RefEnd = n.a;
	const b: RefEnd = n.b ?? n.a;
	const wholeCols = a.r === undefined || b.r === undefined;
	const wholeRows = a.c === undefined || b.c === undefined;
	return {
		sheet: n.sheet,
		r1: wholeCols ? 0 : Math.min(a.r!, b.r!),
		r2: wholeCols ? MAX_ROW : Math.max(a.r!, b.r!),
		c1: wholeRows ? 0 : Math.min(a.c!, b.c!),
		c2: wholeRows ? MAX_COL : Math.max(a.c!, b.c!),
		wholeRows,
		wholeCols
	};
}

/** True when the expression has no cell reference (a constant: 2, 1.21, "x"). */
function constant(n: Node): boolean {
	switch (n.t) {
		case 'num':
		case 'str':
		case 'bool':
		case 'empty':
			return true;
		case 'paren':
		case 'un':
			return constant(n.a);
		case 'bin':
			return constant(n.a) && constant(n.b);
		default:
			return false;
	}
}

/** Number format the result of `n` inherits, or undefined (General). */
export function inferFmt(n: Node, fmtIn: FmtIn): string | undefined {
	switch (n.t) {
		case 'ref':
			return fmtIn(refRange(n));
		case 'paren':
			return inferFmt(n.a, fmtIn);
		case 'un':
			return n.op === '%' ? undefined : inferFmt(n.a, fmtIn);
		case 'bin': {
			if (n.op === '+' || n.op === '-') {
				const fa = inferFmt(n.a, fmtIn);
				const fb = inferFmt(n.b, fmtIn);
				// Date − date = a number of days, not a date.
				if (n.op === '-' && isDateFmt(fa) && isDateFmt(fb)) return undefined;
				return fa ?? fb;
			}
			// × ÷ keep the unit only against a constant (B2*2, B2/12); between cells they make a new unit.
			if (n.op === '*' || n.op === '/') {
				if (constant(n.b)) return inferFmt(n.a, fmtIn);
				if (n.op === '*' && constant(n.a)) return inferFmt(n.b, fmtIn);
			}
			return undefined;
		}
		case 'fn': {
			const name = resolveFn(n.name);
			if (ALL_ARGS.has(name)) {
				for (const a of n.args) {
					const f = inferFmt(a, fmtIn);
					if (f) return f;
				}
				return undefined;
			}
			const which = ONE_ARG[name];
			if (!which) return undefined;
			for (const i of which) {
				const a = n.args[i];
				if (!a) continue;
				const f = inferFmt(a, fmtIn);
				if (f) return f;
			}
			return undefined;
		}
		default:
			return undefined;
	}
}

/** A number format worth inheriting (General / empty do not count). */
export const isRealFmt = (f: string | undefined): f is string => !!f && f.toLowerCase() !== 'general' && f !== '@';
