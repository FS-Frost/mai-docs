// Data validation ↔ exceljs. Writing uses one entry per range; reading gets one entry per cell (exceljs expands
// sqref), regrouped into rectangles. Mapping:
//   list items ↔ list "a,b,c"; listRange ↔ list =A1:A9; checkbox ↔ list "TRUE,FALSE" (Excel has no checkbox rule)
//   number ↔ decimal/whole; date ↔ date; custom formula ↔ custom; text rules → custom formulas (they come back as
//   custom formulas). "Reject" ↔ showErrorMessage with errorStyle stop; help text ↔ input prompt.
import { cellKey, rangeA1, parseA1 } from '../addr.ts';
import { shiftFormula } from '../formula/refs.ts';
import type { Sheet } from '../model.ts';
import { serialToUtcDate, utcDateToSerial } from '../values.ts';
import { groupCells, type DateOp, type NumOp, type Validation, type ValidationRule } from '../validation.ts';

type XDef = {
	type: string;
	operator?: string;
	formulae?: unknown[];
	allowBlank?: boolean;
	showErrorMessage?: boolean;
	errorStyle?: string;
	showInputMessage?: boolean;
	prompt?: string;
};

const OPS: Record<NumOp, string> = { between: 'between', notBetween: 'notBetween', eq: 'equal', ne: 'notEqual', gt: 'greaterThan', gte: 'greaterThanOrEqual', lt: 'lessThan', lte: 'lessThanOrEqual' };
const OPS_BACK = Object.fromEntries(Object.entries(OPS).map(([k, v]) => [v, k as NumOp])) as Record<string, NumOp>;
const DATE_TO_NUM: Record<Exclude<DateOp, 'valid'>, NumOp> = { eq: 'eq', before: 'lt', after: 'gt', onOrBefore: 'lte', onOrAfter: 'gte', between: 'between', notBetween: 'notBetween' };
const NUM_TO_DATE: Partial<Record<NumOp, Exclude<DateOp, 'valid'>>> = { eq: 'eq', lt: 'before', gt: 'after', lte: 'onOrBefore', gte: 'onOrAfter', between: 'between', notBetween: 'notBetween' };

const quote = (s: string) => `"${s.replace(/"/g, '""')}"`;

/** Excel formula text of a rule for the top-left cell `tl` (A1 address), or null when it has no equivalent. */
function toDef(rule: ValidationRule, tl: string, toExcel: (f: string) => string): Omit<XDef, 'showErrorMessage' | 'errorStyle'> | null {
	switch (rule.kind) {
		case 'list':
			return { type: 'list', allowBlank: true, formulae: [quote(rule.items.join(','))] };
		case 'listRange':
			return { type: 'list', allowBlank: true, formulae: [toExcel(rule.range)] };
		case 'checkbox':
			return { type: 'list', allowBlank: true, formulae: [quote(`${rule.checked ?? 'TRUE'},${rule.unchecked ?? 'FALSE'}`)] };
		case 'number':
			return { type: 'decimal', allowBlank: true, operator: OPS[rule.op], formulae: rule.b === undefined ? [rule.a] : [rule.a, rule.b] };
		case 'date':
			if (rule.op === 'valid' || rule.a === undefined) return { type: 'date', allowBlank: true, operator: 'greaterThanOrEqual', formulae: [serialToUtcDate(1)] };
			return { type: 'date', allowBlank: true, operator: OPS[DATE_TO_NUM[rule.op]], formulae: rule.b === undefined ? [serialToUtcDate(rule.a)] : [serialToUtcDate(rule.a), serialToUtcDate(rule.b)] };
		case 'text': {
			const v = quote(rule.value ?? '');
			const f =
				rule.op === 'contains'
					? `ISNUMBER(SEARCH(${v},${tl}))`
					: rule.op === 'notContains'
						? `ISERROR(SEARCH(${v},${tl}))`
						: rule.op === 'equals'
							? `${tl}=${v}`
							: rule.op === 'email'
								? `ISNUMBER(MATCH("*@*.?*",${tl},0))`
								: `OR(LEFT(${tl},7)="http://",LEFT(${tl},8)="https://",LEFT(${tl},4)="www.")`;
			return { type: 'custom', allowBlank: true, formulae: [f] };
		}
		case 'formula':
			return { type: 'custom', allowBlank: true, formulae: [toExcel(rule.f)] };
	}
}

export function writeValidations(ws: { dataValidations: { add: (address: string, v: unknown) => void } }, s: Sheet, toExcel: (f: string) => string) {
	for (const v of s.validations) {
		for (const g of v.ranges) {
			const tl = rangeA1({ r1: g.r1, c1: g.c1, r2: g.r1, c2: g.c1 });
			// Custom formulas are relative to the first range's top-left; other ranges get them shifted.
			const top = v.ranges[0];
			const rule = v.rule.kind === 'formula' ? { ...v.rule, f: shiftFormula(v.rule.f, g.r1 - top.r1, g.c1 - top.c1) } : v.rule;
			const def = toDef(rule, tl, toExcel);
			if (!def) continue;
			ws.dataValidations.add(rangeA1(g), {
				...def,
				showErrorMessage: v.reject,
				errorStyle: v.reject ? 'stop' : 'warning',
				...(v.help ? { showInputMessage: true, prompt: v.help } : {})
			});
		}
	}
}

const unquote = (s: string) => (s.startsWith('"') && s.endsWith('"') ? s.slice(1, -1).replace(/""/g, '"') : null);
const numOf = (x: unknown) => (typeof x === 'number' ? x : typeof x === 'string' && x.trim() !== '' && Number.isFinite(Number(x)) ? Number(x) : undefined);
const dateOf = (x: unknown) => (x instanceof Date ? utcDateToSerial(x) : numOf(x));

function fromDef(d: XDef, fromExcel: (f: string) => string): ValidationRule | null {
	const f0 = d.formulae?.[0];
	const f1 = d.formulae?.[1];
	switch (d.type) {
		case 'list': {
			const text = typeof f0 === 'string' ? f0 : '';
			const inline = unquote(text);
			if (inline === null) return text ? { kind: 'listRange', range: fromExcel(text.replace(/^=/, '')) } : null;
			const items = inline.split(',').map((x) => x.trim());
			if (items.length === 2 && items[0].toUpperCase() === 'TRUE' && items[1].toUpperCase() === 'FALSE') return { kind: 'checkbox' };
			return { kind: 'list', items };
		}
		case 'whole':
		case 'decimal': {
			const op = OPS_BACK[d.operator ?? 'between'] ?? 'between';
			const a = numOf(f0);
			if (a === undefined) return null;
			return { kind: 'number', op, a, b: numOf(f1) };
		}
		case 'date': {
			const op = OPS_BACK[d.operator ?? 'between'] ?? 'between';
			const a = dateOf(f0);
			if (a === undefined) return null;
			if (op === 'gte' && a <= 1) return { kind: 'date', op: 'valid' };
			const dop = NUM_TO_DATE[op];
			return dop ? { kind: 'date', op: dop, a, b: dateOf(f1) } : null;
		}
		case 'custom':
			return typeof f0 === 'string' && f0 ? { kind: 'formula', f: fromExcel(f0.replace(/^=/, '')) } : null;
	}
	return null;
}

/** Rules from exceljs' per-cell model. Returns the rules and whether some could not be read. */
export function readValidations(model: Record<string, XDef> | undefined, fromExcel: (f: string) => string): { list: Validation[]; lossy: boolean } {
	if (!model) return { list: [], lossy: false };
	const groups = new Map<string, { def: XDef; keys: number[] }>();
	for (const [addr, def] of Object.entries(model)) {
		const p = parseA1(addr);
		if (!p || !def) continue;
		const k = JSON.stringify(def);
		(groups.get(k) ?? groups.set(k, { def, keys: [] }).get(k)!).keys.push(cellKey(p.r, p.c));
	}
	const list: Validation[] = [];
	let lossy = false;
	for (const { def, keys } of groups.values()) {
		const ranges = groupCells(keys);
		// exceljs repeats the top-left formula for every cell: it stays relative to the first range's top-left.
		const rule = fromDef(def, fromExcel);
		if (!rule) {
			lossy = true;
			continue;
		}
		list.push({ id: crypto.randomUUID(), ranges, rule, reject: !!def.showErrorMessage && (def.errorStyle ?? 'stop') === 'stop', help: def.prompt || undefined });
	}
	return { list, lossy };
}

