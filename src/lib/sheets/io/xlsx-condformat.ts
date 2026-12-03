// Conditional formatting ↔ exceljs. Numbers ↔ cellIs; text ↔ containsText/beginsWith/endsWith (exceljs only keeps
// the formula on read, so the usual formula shapes are recognised); empty/not empty ↔ LEN(TRIM()) expressions;
// dates and custom formulas ↔ expressions (dates come back as custom formulas); color scales ↔ colorScale.
// Rules Excel has and Sheets does not (data bars, icon sets, top 10, above average…) are reported as lost.
import { parseRefText, rangeA1, type Range } from '../addr.ts';
import type { Sheet } from '../model.ts';
import { dateWindow, type CfCond, type CfRule, type CfStyle, type ScalePoint } from '../condformat.ts';
import { serialToParts } from '../values.ts';
import type { NumOp } from '../validation.ts';

type XRule = {
	type: string;
	operator?: string;
	formulae?: unknown[];
	text?: string;
	timePeriod?: string;
	priority?: number;
	style?: { fill?: { bgColor?: { argb?: string }; fgColor?: { argb?: string } } | null; font?: { color?: { argb?: string }; bold?: boolean; italic?: boolean; underline?: boolean | string; strike?: boolean } | null };
	cfvo?: { type: string; value?: number }[];
	color?: { argb?: string }[];
};

const OPS: Record<NumOp, string> = { between: 'between', notBetween: 'notBetween', eq: 'equal', ne: 'notEqual', gt: 'greaterThan', gte: 'greaterThanOrEqual', lt: 'lessThan', lte: 'lessThanOrEqual' };
const OPS_BACK = Object.fromEntries(Object.entries(OPS).map(([k, v]) => [v, k as NumOp])) as Record<string, NumOp>;

const argb = (hex: string) => `FF${hex.replace('#', '').toUpperCase()}`;
const fromArgb = (a?: string) => (a && /^[0-9a-f]{8}$/i.test(a) ? `#${a.slice(2).toLowerCase()}` : undefined);
const q = (s: string) => `"${s.replace(/"/g, '""')}"`;

function xStyle(s: CfStyle) {
	const font: Record<string, unknown> = {};
	if (s.color) font.color = { argb: argb(s.color) };
	if (s.bold) font.bold = true;
	if (s.italic) font.italic = true;
	if (s.underline) font.underline = true;
	if (s.strike) font.strike = true;
	return {
		...(s.fill ? { fill: { type: 'pattern', pattern: 'solid', bgColor: { argb: argb(s.fill) } } } : {}),
		...(Object.keys(font).length ? { font } : {})
	};
}

function dateFormula(cond: Extract<CfCond, { kind: 'date' }>, tl: string) {
	const d = `INT(${tl})`;
	if (cond.when === 'exact') {
		const p = serialToParts(cond.value ?? 0);
		const day = `DATE(${p.y},${p.m},${p.d})`;
		return cond.op === 'is' ? `${d}=${day}` : cond.op === 'before' ? `${d}<${day}` : `${d}>${day}`;
	}
	// Window relative to TODAY(): offsets from dateWindow with today = 0.
	const [from, to] = dateWindow(cond.when, 0);
	const at = (n: number) => (n === 0 ? 'TODAY()' : `TODAY()${n > 0 ? '+' : ''}${n}`);
	return cond.op === 'is' ? `AND(ISNUMBER(${tl}),${d}>=${at(from)},${d}<=${at(to)})` : cond.op === 'before' ? `AND(ISNUMBER(${tl}),${d}<${at(from)})` : `AND(ISNUMBER(${tl}),${d}>${at(to)})`;
}

function toXRule(rule: CfRule, tl: string, priority: number, toExcel: (f: string) => string): XRule {
	if (rule.type === 'scale') {
		const pts = [rule.min, ...(rule.mid ? [rule.mid] : []), rule.max];
		return {
			type: 'colorScale',
			priority,
			cfvo: pts.map((p) => (p.kind === 'min' || p.kind === 'max' ? { type: p.kind } : { type: p.kind === 'number' ? 'num' : p.kind, value: p.value ?? 0 })),
			color: pts.map((p) => ({ argb: argb(p.color) }))
		};
	}
	const style = xStyle(rule.style) as XRule['style'];
	const c = rule.cond;
	switch (c.kind) {
		case 'number':
			return { type: 'cellIs', operator: OPS[c.op], formulae: c.b === undefined ? [c.a] : [c.a, c.b], priority, style };
		case 'text':
			if (c.op === 'equals') return { type: 'cellIs', operator: 'equal', formulae: [q(c.value)], priority, style };
			return { type: 'containsText', operator: { contains: 'containsText', notContains: 'notContains', startsWith: 'beginsWith', endsWith: 'endsWith' }[c.op], text: c.value, priority, style };
		case 'empty':
			return { type: 'expression', formulae: [`LEN(TRIM(${tl}))=0`], priority, style };
		case 'notEmpty':
			return { type: 'expression', formulae: [`LEN(TRIM(${tl}))>0`], priority, style };
		case 'date':
			return { type: 'expression', formulae: [dateFormula(c, tl)], priority, style };
		case 'formula':
			return { type: 'expression', formulae: [toExcel(c.f)], priority, style };
	}
}

export function writeCondFormats(ws: { addConditionalFormatting: (cf: { ref: string; rules: XRule[] }) => void }, s: Sheet, toExcel: (f: string) => string) {
	s.condFormats.forEach((rule, i) => {
		if (!rule.ranges.length) return;
		const top = rule.ranges[0];
		const tl = rangeA1({ r1: top.r1, c1: top.c1, r2: top.r1, c2: top.c1 });
		ws.addConditionalFormatting({ ref: rule.ranges.map((g) => rangeA1(g)).join(' '), rules: [toXRule(rule, tl, i + 1, toExcel)] });
	});
}

// ---------- Read ----------

function readStyle(x: XRule['style']): CfStyle {
	const out: CfStyle = {};
	const fill = fromArgb(x?.fill?.bgColor?.argb) ?? fromArgb(x?.fill?.fgColor?.argb);
	if (fill) out.fill = fill;
	const color = fromArgb(x?.font?.color?.argb);
	if (color) out.color = color;
	if (x?.font?.bold) out.bold = true;
	if (x?.font?.italic) out.italic = true;
	if (x?.font?.underline) out.underline = true;
	if (x?.font?.strike) out.strike = true;
	return out;
}

const unq = (s: string) => s.slice(1, -1).replace(/""/g, '"');
const STR = '"((?:[^"]|"")*)"';
const REF = '\\$?[A-Za-z]{1,3}\\$?\\d+';

/** Recognises the formulas Excel/exceljs use for text and empty rules. */
function textCond(f: string): CfCond | null {
	let m: RegExpExecArray | null;
	if ((m = new RegExp(`^NOT\\(ISERROR\\(SEARCH\\(${STR},${REF}\\)\\)\\)$`, 'i').exec(f))) return { kind: 'text', op: 'contains', value: unq(`"${m[1]}"`) };
	if ((m = new RegExp(`^ISERROR\\(SEARCH\\(${STR},${REF}\\)\\)$`, 'i').exec(f))) return { kind: 'text', op: 'notContains', value: unq(`"${m[1]}"`) };
	if ((m = new RegExp(`^LEFT\\(${REF},LEN\\(${STR}\\)\\)=${STR}$`, 'i').exec(f))) return { kind: 'text', op: 'startsWith', value: unq(`"${m[1]}"`) };
	if ((m = new RegExp(`^RIGHT\\(${REF},LEN\\(${STR}\\)\\)=${STR}$`, 'i').exec(f))) return { kind: 'text', op: 'endsWith', value: unq(`"${m[1]}"`) };
	if (new RegExp(`^LEN\\(TRIM\\(${REF}\\)\\)=0$`, 'i').test(f)) return { kind: 'empty' };
	if (new RegExp(`^LEN\\(TRIM\\(${REF}\\)\\)>0$`, 'i').test(f)) return { kind: 'notEmpty' };
	return null;
}

const num = (x: unknown) => (typeof x === 'number' ? x : typeof x === 'string' && x.trim() !== '' && Number.isFinite(Number(x)) ? Number(x) : undefined);

function fromXRule(x: XRule, ranges: Range[], fromExcel: (f: string) => string): CfRule | null {
	const id = crypto.randomUUID();
	if (x.type === 'colorScale') {
		const pts: ScalePoint[] = (x.cfvo ?? []).map((v, i) => ({
			kind: v.type === 'min' || v.type === 'max' ? v.type : v.type === 'num' ? 'number' : v.type === 'percent' ? 'percent' : 'percentile',
			value: v.value,
			color: fromArgb(x.color?.[i]?.argb) ?? '#ffffff'
		}));
		if (pts.length < 2) return null;
		return { id, ranges, type: 'scale', min: pts[0], mid: pts.length === 3 ? pts[1] : undefined, max: pts[pts.length - 1] };
	}
	const style = readStyle(x.style);
	const f0 = x.formulae?.[0];
	let cond: CfCond | null = null;
	if (x.type === 'cellIs') {
		const op = OPS_BACK[x.operator ?? ''];
		if (typeof f0 === 'string' && /^".*"$/.test(f0) && op === 'eq') cond = { kind: 'text', op: 'equals', value: unq(f0) };
		else if (op && num(f0) !== undefined) cond = { kind: 'number', op, a: num(f0)!, b: num(x.formulae?.[1]) };
		else if (op && typeof f0 === 'string') cond = { kind: 'formula', f: fromExcel(`${ranges[0] ? rangeA1({ ...ranges[0], r2: ranges[0].r1, c2: ranges[0].c1 }) : 'A1'}${{ eq: '=', ne: '<>', gt: '>', gte: '>=', lt: '<', lte: '<=' }[op as 'eq'] ?? '='}${f0}`) };
	} else if (x.type === 'containsText' || x.type === 'expression') {
		const f = typeof f0 === 'string' ? f0.replace(/^=/, '') : '';
		cond = textCond(f) ?? (x.text !== undefined && x.type === 'containsText' ? { kind: 'text', op: x.operator === 'notContains' ? 'notContains' : x.operator === 'beginsWith' ? 'startsWith' : x.operator === 'endsWith' ? 'endsWith' : 'contains', value: x.text } : f ? { kind: 'formula', f: fromExcel(f) } : null);
	} else if (x.type === 'timePeriod') {
		const when = ({ today: 'today', yesterday: 'yesterday', tomorrow: 'tomorrow', last7Days: 'pastWeek' } as const)[x.timePeriod as 'today'];
		if (when) cond = { kind: 'date', op: 'is', when };
	}
	return cond ? { id, ranges, type: 'single', cond, style } : null;
}

/** Rules from exceljs' conditionalFormattings, in priority order. Returns whether some could not be read. */
export function readCondFormats(list: { ref: string; rules: XRule[] }[] | undefined, fromExcel: (f: string) => string): { rules: CfRule[]; lossy: boolean } {
	const all: { p: number; rule: CfRule }[] = [];
	let lossy = false;
	for (const cf of list ?? []) {
		const ranges = cf.ref
			.split(/\s+/)
			.map((x) => parseRefText(x))
			.filter((g): g is Range => !!g);
		if (!ranges.length) continue;
		for (const x of cf.rules ?? []) {
			const rule = fromXRule(x, ranges, fromExcel);
			if (rule) all.push({ p: x.priority ?? 1e9, rule });
			else lossy = true;
		}
	}
	return { rules: all.sort((a, b) => a.p - b.p).map((x) => x.rule), lossy };
}

