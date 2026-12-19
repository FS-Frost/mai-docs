// Spreadsheet controller: owns the workbook (non-reactive, potentially large), the recalculation engine and the
// undo history. Components read `book.rev` to re-render after any change.
import { untrack } from 'svelte';
import { i18n } from '../i18n/index.svelte.ts';
import { cellKey, keyCol, keyRow, norm, type Range } from './addr.ts';
import { applyFilter } from './filter.ts';
import { defaultAlign, displayColor, displayText, isDateFmt } from './format.ts';
import { Engine } from './formula/engine.ts';
import { shiftFormula } from './formula/refs.ts';
import { parseInput } from './input.ts';
import {
	fromContent,
	getSheet,
	mergeAt,
	sheetByName,
	styleIndex,
	styleOf,
	toContent,
	type Cell,
	type CellStyle,
	type Filter,
	type FilterCriterion,
	type Sheet,
	type SheetObject,
	type Workbook,
	type WorkbookContent
} from './model.ts';
import * as ops from './ops.ts';
import { resolveRange } from './charts.ts';
import { quoteSheet, tryParse } from './formula/parse.ts';
import type { Node } from './formula/ast.ts';
import { inferFmt, isRealFmt, type RangeRef } from './autofmt.ts';
import { isValid, validationAt, type Validation, type ValidationRule } from './validation.ts';
import { condMatches, inRanges, numbersIn, scaleColor, type CfRule, type CfStyle } from './condformat.ts';
import { jsDateToSerial, type Value } from './values.ts';

type Entry = { undo: () => void; redo: () => void; sheet: string };

const HISTORY = 200;

/** Paste special: everything, values only, formats only, formulas only. */
export type PasteMode = 'all' | 'values' | 'formats' | 'formulas';

export type Display = { text: string; align: 'left' | 'center' | 'right'; color?: string; style: CellStyle };

export class Book {
	wb: Workbook;
	engine: Engine;
	rev = $state(0);
	canUndo = $state(false);
	canRedo = $state(false);
	/** Called after every committed change (autosave). */
	onChange: () => void = () => {};

	private undoStack: Entry[] = [];
	private redoStack: Entry[] = [];

	constructor(content: WorkbookContent) {
		this.wb = fromContent(content);
		this.engine = new Engine(this.wb);
		this.engine.rebuild();
		for (const s of this.wb.sheets) this.refilter(s);
	}

	get locale() {
		return i18n.locale;
	}

	get active(): Sheet {
		return getSheet(this.wb, this.wb.active) ?? this.wb.sheets[0];
	}

	sheet(id: string) {
		return getSheet(this.wb, id);
	}

	setActive(id: string) {
		if (this.wb.active === id) return;
		this.wb.active = id;
		this.bump(false);
		this.onChange();
	}

	content(): WorkbookContent {
		return toContent(this.wb);
	}

	// ---------- Reading ----------

	cell(s: Sheet, r: number, c: number): Cell | undefined {
		return s.cells.get(cellKey(r, c));
	}

	styleAt(s: Sheet, r: number, c: number): CellStyle {
		return styleOf(this.wb, this.cell(s, r, c));
	}

	display(s: Sheet, r: number, c: number): Display {
		const cell = this.cell(s, r, c);
		const style = styleOf(this.wb, cell);
		const v = cell?.v;
		const fmt = this.numFmtAt(s, r, c);
		return {
			text: displayText(v, fmt, this.locale),
			align: style.hAlign ?? defaultAlign(v),
			color: displayColor(v, fmt),
			style
		};
	}

	text(s: Sheet, r: number, c: number) {
		return displayText(this.cell(s, r, c)?.v, this.numFmtAt(s, r, c), this.locale);
	}

	// ---------- Automatic format of formula results (sheets/autofmt.ts) ----------

	private fmtCache = new Map<string, string | null>();
	private fmtRev = -1;
	private astCache = new Map<string, Node | null>();

	/** Number format the cell is shown with: its own, else the automatic one of its formula. */
	numFmtAt(s: Sheet, r: number, c: number): string | undefined {
		const cell = this.cell(s, r, c);
		const own = styleOf(this.wb, cell).numFmt;
		if (isRealFmt(own) || !cell?.f) return own;
		return this.autoFmt(s, r, c) ?? own;
	}

	/** Format a formula cell inherits from its references (undefined = none), cached per revision. */
	autoFmt(s: Sheet, r: number, c: number, depth = 0): string | undefined {
		if (this.fmtRev !== this.rev) {
			this.fmtCache.clear();
			this.fmtRev = this.rev;
		}
		const key = `${s.id}:${cellKey(r, c)}`;
		if (this.fmtCache.has(key)) return this.fmtCache.get(key) ?? undefined;
		const cell = this.cell(s, r, c);
		if (!cell?.f || depth > 30) return undefined;
		this.fmtCache.set(key, null); // cycle guard: a reference back to this cell finds "none"
		let ast = this.astCache.get(cell.f);
		if (ast === undefined) {
			ast = tryParse(cell.f);
			if (this.astCache.size > 5000) this.astCache.clear();
			this.astCache.set(cell.f, ast);
		}
		const f = ast ? inferFmt(ast, (g) => this.firstFmt(g.sheet === undefined ? s : sheetByName(this.wb, g.sheet), g, depth + 1)) : undefined;
		this.fmtCache.set(key, f ?? null);
		return f;
	}

	/** First number format (own or automatic) of the cells of a range, row by row. */
	private firstFmt(s: Sheet | undefined, g: RangeRef, depth: number): string | undefined {
		if (!s) return undefined;
		const fmtOf = (r: number, c: number, cell: Cell) => {
			const own = styleOf(this.wb, cell).numFmt;
			if (isRealFmt(own)) return own;
			return cell.f ? this.autoFmt(s, r, c, depth) : undefined;
		};
		const area = (g.r2 - g.r1 + 1) * (g.c2 - g.c1 + 1);
		if (area <= 4096) {
			for (let r = g.r1; r <= g.r2; r++)
				for (let c = g.c1; c <= g.c2; c++) {
					const cell = s.cells.get(cellKey(r, c));
					const f = cell && fmtOf(r, c, cell);
					if (f) return f;
				}
			return undefined;
		}
		// Big ranges (B:B, 2:2, A1:Z50000): only the cells that exist, in position order.
		const keys: number[] = [];
		for (const k of s.cells.keys()) {
			const r = keyRow(k);
			const c = keyCol(k);
			if (r >= g.r1 && r <= g.r2 && c >= g.c1 && c <= g.c2) keys.push(k);
		}
		keys.sort((a, b) => a - b);
		for (const k of keys) {
			const f = fmtOf(keyRow(k), keyCol(k), s.cells.get(k)!);
			if (f) return f;
		}
		return undefined;
	}

	// ---------- History ----------

	private push(e: Entry) {
		this.undoStack.push(e);
		if (this.undoStack.length > HISTORY) this.undoStack.shift();
		this.redoStack = [];
		this.syncFlags();
	}

	private syncFlags() {
		this.canUndo = this.undoStack.length > 0;
		this.canRedo = this.redoStack.length > 0;
	}

	undo() {
		const e = this.undoStack.pop();
		if (!e) return;
		e.undo();
		this.redoStack.push(e);
		if (getSheet(this.wb, e.sheet)) this.wb.active = e.sheet;
		this.syncFlags();
		this.bump();
	}

	redo() {
		const e = this.redoStack.pop();
		if (!e) return;
		e.redo();
		this.undoStack.push(e);
		if (getSheet(this.wb, e.sheet)) this.wb.active = e.sheet;
		this.syncFlags();
		this.bump();
	}

	private bump(changed = true) {
		for (const s of this.wb.sheets) if (s.filter || s.hiddenRows.size || s.hidden.size) this.refilter(s);
		untrack(() => this.rev++);
		if (changed) this.onChange();
	}

	private refilter(s: Sheet) {
		applyFilter(s, (r, c) => this.text(s, r, c));
	}

	// ---------- Cell edits ----------

	/** Applies cell changes with undo. */
	setCells(sheetId: string, changes: ops.CellChange[]) {
		const s = this.sheet(sheetId);
		if (!s || !changes.length) return;
		const run = (ch: ops.CellChange[]) => {
			const inv = ops.applyCells(s, ch);
			this.grow(s, ch);
			this.engine.update(ch.map(([key]) => ({ sheetId, key })));
			return inv;
		};
		const inverse = run(changes);
		this.push({ undo: () => run(inverse), redo: () => run(changes), sheet: sheetId });
		this.bump();
	}

	private grow(s: Sheet, ch: ops.CellChange[]) {
		for (const [k] of ch) {
			const r = keyRow(k);
			const c = keyCol(k);
			if (r >= s.rows) s.rows = r + 1;
			if (c >= s.cols) s.cols = c + 1;
		}
	}

	/** User typed `text` into (r, c). */
	setInput(sheetId: string, r: number, c: number, text: string) {
		const s = this.sheet(sheetId);
		if (!s) return;
		const prev = this.cell(s, r, c);
		const style = styleOf(this.wb, prev);
		const p = parseInput(text, this.locale, style.numFmt);
		const next: Cell = { s: prev?.s };
		if (p.f) next.f = p.f;
		else next.v = p.v;
		if (p.numFmt) next.s = styleIndex(this.wb, { ...style, numFmt: p.numFmt });
		this.setCells(sheetId, [[cellKey(r, c), next]]);
	}

	/** Sets the same text in every cell of the ranges (Ctrl+Enter). Formulas are shifted per cell. */
	fillInput(sheetId: string, ranges: Range[], text: string, origin: { r: number; c: number }) {
		const s = this.sheet(sheetId);
		if (!s) return;
		const changes: ops.CellChange[] = [];
		for (const g of ranges)
			for (let r = g.r1; r <= g.r2; r++)
				for (let c = g.c1; c <= g.c2; c++) {
					const prev = this.cell(s, r, c);
					const style = styleOf(this.wb, prev);
					const p = parseInput(text, this.locale, style.numFmt);
					const next: Cell = { s: prev?.s };
					if (p.f) next.f = shiftFormula(p.f, r - origin.r, c - origin.c);
					else next.v = p.v;
					if (p.numFmt) next.s = styleIndex(this.wb, { ...style, numFmt: p.numFmt });
					changes.push([cellKey(r, c), next]);
				}
		this.setCells(sheetId, changes);
	}

	clear(sheetId: string, ranges: Range[], what: 'contents' | 'formats' | 'all') {
		const s = this.sheet(sheetId);
		if (!s) return;
		const changes: ops.CellChange[] = [];
		for (const g of this.clampRanges(s, ranges))
			for (const [k, cell] of s.cells) {
				const r = keyRow(k);
				const c = keyCol(k);
				if (r < g.r1 || r > g.r2 || c < g.c1 || c > g.c2) continue;
				if (what === 'all') changes.push([k, undefined]);
				else if (what === 'contents') changes.push([k, cell.s ? { s: cell.s } : undefined]);
				else changes.push([k, { v: cell.v, f: cell.f }]);
			}
		this.setCells(sheetId, changes);
	}

	/** Ranges limited to the used area (whole-column selections can be huge). */
	clampRanges(s: Sheet, ranges: Range[]): Range[] {
		return ranges.map((g) => ({ r1: g.r1, c1: g.c1, r2: Math.min(g.r2, s.rows - 1), c2: Math.min(g.c2, s.cols - 1) }));
	}

	/** Applies a style patch (or transform) to every cell of the ranges. */
	setStyle(sheetId: string, ranges: Range[], patch: Partial<CellStyle> | ((s: CellStyle, r: number, c: number) => CellStyle)) {
		const s = this.sheet(sheetId);
		if (!s) return;
		const changes: ops.CellChange[] = [];
		const cache = new Map<number, number>();
		for (const g of this.clampRanges(s, ranges))
			for (let r = g.r1; r <= g.r2; r++)
				for (let c = g.c1; c <= g.c2; c++) {
					const cell = this.cell(s, r, c);
					const cur = cell?.s ?? 0;
					let idx: number;
					if (typeof patch === 'function') idx = styleIndex(this.wb, patch(styleOf(this.wb, cell), r, c));
					else {
						const hit = cache.get(cur);
						idx = hit ?? styleIndex(this.wb, { ...styleOf(this.wb, cell), ...patch });
						cache.set(cur, idx);
					}
					if (idx === cur) continue;
					changes.push([cellKey(r, c), { v: cell?.v, f: cell?.f, s: idx || undefined }]);
				}
		this.setCells(sheetId, changes);
	}

	// ---------- Non-cell sheet properties (with undo) ----------

	private meta<T>(sheetId: string, get: (s: Sheet) => T, set: (s: Sheet, v: T) => void, next: T) {
		const s = this.sheet(sheetId);
		if (!s) return;
		const prev = structuredClone(get(s));
		const apply = (v: T) => {
			set(s, structuredClone(v));
		};
		apply(next);
		this.push({ undo: () => apply(prev), redo: () => apply(next), sheet: sheetId });
		this.bump();
	}

	// ---------- Conditional formatting ----------

	/** Replaces the sheet's conditional formatting rules (one undo step). */
	setCondFormats(sheetId: string, list: CfRule[]) {
		this.meta(sheetId, (x) => x.condFormats, (x, v) => (x.condFormats = v), list);
	}

	private scaleCache = new Map<string, number[]>();
	private scaleRev = -1;

	/** Style the conditional formatting adds to (r, c), or null: the first rule that applies wins (Sheets). */
	condStyle(s: Sheet, r: number, c: number): CfStyle | null {
		if (!s.condFormats.length) return null;
		if (this.scaleRev !== this.rev) {
			this.scaleCache.clear();
			this.scaleRev = this.rev;
		}
		const v = this.cell(s, r, c)?.v;
		for (const rule of s.condFormats) {
			if (!inRanges(rule.ranges, r, c)) continue;
			if (rule.type === 'scale') {
				let nums = this.scaleCache.get(rule.id);
				if (!nums) this.scaleCache.set(rule.id, (nums = numbersIn(rule.ranges, (rr, cc) => this.cell(s, rr, cc)?.v)));
				const fill = scaleColor(rule, v, nums);
				if (fill) return { fill };
				continue;
			}
			const top = rule.ranges[0];
			const cond = rule.cond;
			const ok = condMatches(cond, v, {
				shown: this.text(s, r, c),
				today: Math.floor(jsDateToSerial(new Date())),
				evalFormula: () => (cond.kind === 'formula' ? this.engine.evalAt(s.id, r, c, shiftFormula(cond.f, r - top.r1, c - top.c1)) : null)
			});
			if (ok) return rule.style;
		}
		return null;
	}

	// ---------- Data validation ----------

	/** Replaces the sheet's validation rules (one undo step). */
	setValidations(sheetId: string, list: Validation[]) {
		this.meta(sheetId, (x) => x.validations, (x, v) => (x.validations = v), list);
	}

	/** Rule at (r, c) and whether `v` (default: the cell's value) satisfies it. null = no rule. */
	checkCell(s: Sheet, r: number, c: number, v: Value | undefined = this.cell(s, r, c)?.v): { rule: Validation; ok: boolean } | null {
		const rule = validationAt(s.validations, r, c);
		if (!rule) return null;
		const ok = isValid(rule.rule, v, {
			shown: v === this.cell(s, r, c)?.v ? this.text(s, r, c) : undefined,
			listValues: () => this.listValues(s, rule.rule),
			evalFormula: () => {
				if (rule.rule.kind !== 'formula') return null;
				const top = rule.ranges[0];
				return this.engine.evalAt(s.id, r, c, shiftFormula(rule.rule.f, r - top.r1, c - top.c1));
			}
		});
		return { rule, ok };
	}

	/** Items of a dropdown rule (for listRange: the displayed non-empty values of the range, without repeats). */
	listValues(s: Sheet, rule: ValidationRule): string[] {
		if (rule.kind === 'list') return rule.items;
		if (rule.kind !== 'listRange') return [];
		const text = /!/.test(rule.range) ? rule.range : `${quoteSheet(s.name)}!${rule.range}`;
		const hit = resolveRange(this.wb, text);
		if (!hit) return [];
		const out = new Set<string>();
		const g = hit.range;
		for (let r = g.r1; r <= Math.min(g.r2, g.r1 + 999); r++) for (let c = g.c1; c <= g.c2; c++) {
			const t = this.text(hit.sheet, r, c);
			if (t) out.add(t);
		}
		return [...out];
	}

	/** Hides or shows rows/columns (one undo step). */
	setHidden(sheetId: string, axis: 'row' | 'col', indices: number[], hide: boolean) {
		const s = this.sheet(sheetId);
		if (!s || !indices.length) return;
		const key = axis === 'row' ? 'hiddenRows' : 'hiddenCols';
		const next = new Set(s[key]);
		for (const i of indices) {
			if (hide) next.add(i);
			else next.delete(i);
		}
		if (next.size === s[key].size && indices.every((i) => s[key].has(i) === hide)) return;
		this.meta(sheetId, (x) => [...x[key]], (x, v) => (x[key] = new Set(v)), [...next]);
	}

	resize(sheetId: string, axis: 'row' | 'col', indices: number[], size: number | undefined) {
		const key = axis === 'row' ? 'rowHeights' : 'colWidths';
		const s = this.sheet(sheetId);
		if (!s) return;
		const next = new Map(s[key]);
		for (const i of indices) if (size === undefined) next.delete(i);
		else next.set(i, Math.max(4, Math.round(size)));
		this.meta(
			sheetId,
			(x) => [...x[key]],
			(x, v) => (x[key] = new Map(v)),
			[...next]
		);
	}

	setFreeze(sheetId: string, rows: number, cols: number) {
		this.meta(
			sheetId,
			(x) => x.freeze,
			(x, v) => (x.freeze = v),
			{ rows, cols }
		);
	}

	setFilter(sheetId: string, filter: Filter | undefined) {
		this.meta(
			sheetId,
			(x) => x.filter,
			(x, v) => {
				x.filter = v;
				this.refilter(x);
			},
			filter
		);
	}

	setFilterCriterion(sheetId: string, col: number, cr: FilterCriterion | undefined) {
		const s = this.sheet(sheetId);
		if (!s?.filter) return;
		const criteria = { ...s.filter.criteria };
		if (cr && (cr.values || cr.cond)) criteria[col] = cr;
		else delete criteria[col];
		this.setFilter(sheetId, { ...s.filter, criteria });
	}

	merge(sheetId: string, ranges: Range[]) {
		const s = this.sheet(sheetId);
		if (!s) return;
		const add = ranges.map(norm).filter((g) => g.r1 !== g.r2 || g.c1 !== g.c2);
		if (!add.length) return;
		// Values outside the top-left cell are discarded, like Excel.
		const changes: ops.CellChange[] = [];
		for (const g of add)
			for (const [k, cell] of s.cells) {
				const r = keyRow(k);
				const c = keyCol(k);
				if (r < g.r1 || r > g.r2 || c < g.c1 || c > g.c2 || (r === g.r1 && c === g.c1)) continue;
				if (cell.f || cell.v !== undefined) changes.push([k, cell.s ? { s: cell.s } : undefined]);
			}
		this.group(sheetId, () => {
			if (changes.length) this.setCells(sheetId, changes);
			const kept = s.merges.filter((m) => !add.some((g) => g.r1 <= m.r2 && m.r1 <= g.r2 && g.c1 <= m.c2 && m.c1 <= g.c2));
			this.meta(
				sheetId,
				(x) => x.merges,
				(x, v) => (x.merges = v),
				[...kept, ...add]
			);
		});
	}

	unmerge(sheetId: string, ranges: Range[]) {
		const s = this.sheet(sheetId);
		if (!s) return;
		const kept = s.merges.filter((m) => !ranges.some((g) => g.r1 <= m.r2 && m.r1 <= g.r2 && g.c1 <= m.c2 && m.c1 <= g.c2));
		this.meta(
			sheetId,
			(x) => x.merges,
			(x, v) => (x.merges = v),
			kept
		);
	}

	// ---------- Floating objects (images, charts) ----------

	private setObjects(sheetId: string, next: SheetObject[]) {
		this.meta(
			sheetId,
			(x) => x.objects,
			(x, v) => (x.objects = v),
			next
		);
	}

	object(sheetId: string, id: string) {
		return this.sheet(sheetId)?.objects.find((o) => o.id === id);
	}

	addObject(sheetId: string, obj: SheetObject) {
		const s = this.sheet(sheetId);
		if (s) this.setObjects(sheetId, [...s.objects, obj]);
	}

	updateObject(sheetId: string, id: string, patch: Partial<SheetObject>) {
		const s = this.sheet(sheetId);
		if (!s) return;
		this.setObjects(
			sheetId,
			s.objects.map((o) => (o.id === id ? ({ ...o, ...patch } as SheetObject) : o))
		);
	}

	removeObject(sheetId: string, id: string) {
		const s = this.sheet(sheetId);
		if (s) this.setObjects(sheetId, s.objects.filter((o) => o.id !== id));
	}

	/** Moves an object to the end (drawn on top). */
	bringToFront(sheetId: string, id: string) {
		const s = this.sheet(sheetId);
		const o = s?.objects.find((x) => x.id === id);
		if (s && o) this.setObjects(sheetId, [...s.objects.filter((x) => x.id !== id), o]);
	}

	/** Groups several recorded changes into one undo step. */
	group(sheetId: string, fn: () => void) {
		const before = this.undoStack.length;
		fn();
		const entries = this.undoStack.splice(before);
		if (!entries.length) return;
		this.push({
			undo: () => [...entries].reverse().forEach((e) => e.undo()),
			redo: () => entries.forEach((e) => e.redo()),
			sheet: sheetId
		});
	}

	// ---------- Structural (snapshot undo) ----------

	structural(sheetId: string, fn: () => void) {
		const before = toContent(this.wb);
		fn();
		const after = toContent(this.wb);
		const restore = (c: WorkbookContent) => {
			ops.restore(this.wb, c);
			this.engine.rebuild();
			for (const s of this.wb.sheets) this.refilter(s);
		};
		this.engine.rebuild();
		this.push({ undo: () => restore(before), redo: () => restore(after), sheet: sheetId });
		this.bump();
	}

	insert(sheetId: string, axis: 'row' | 'col', at: number, count: number) {
		this.structural(sheetId, () => ops.insertOrDelete(this.wb, sheetId, axis, at, count, 'insert'));
	}

	remove(sheetId: string, axis: 'row' | 'col', at: number, count: number) {
		this.structural(sheetId, () => ops.insertOrDelete(this.wb, sheetId, axis, at, count, 'delete'));
	}

	addRows(sheetId: string, n: number) {
		const s = this.sheet(sheetId);
		if (!s) return;
		this.meta(
			sheetId,
			(x) => x.rows,
			(x, v) => (x.rows = v),
			s.rows + n
		);
	}

	sort(sheetId: string, range: Range, col: number, desc: boolean, header: boolean) {
		const s = this.sheet(sheetId);
		if (!s) return;
		const g = this.clampRanges(s, [range])[0];
		this.setCells(sheetId, ops.sortRange(s, g, col, desc, header));
	}

	fill(sheetId: string, source: Range, target: Range) {
		const s = this.sheet(sheetId);
		if (!s) return;
		this.setCells(
			sheetId,
			ops.fillChanges(s, source, target, (c) => isDateFmt(styleOf(this.wb, c).numFmt))
		);
	}

	/** Moves (cut/paste) or copies cell contents with formula shifting. */
	/**
	 * Pastes copied cells at `at`. mode: all, values (keep target formats), formats (keep target contents), formulas
	 * (formulas and values, keep target formats). transpose swaps rows and columns. Relative references move by the
	 * distance between each cell's source and destination (not on cut, like Excel).
	 */
	pasteCells(
		sheetId: string,
		at: { r: number; c: number },
		grid: (Cell | undefined)[][],
		origin: { r: number; c: number } | null,
		opts: { mode?: PasteMode; transpose?: boolean; cutFrom?: { sheetId: string; range: Range } } = {}
	) {
		const s = this.sheet(sheetId);
		if (!s) return;
		const mode = opts.mode ?? 'all';
		const changes: ops.CellChange[] = [];
		const cutChanges: ops.CellChange[] = [];
		if (opts.cutFrom) {
			const g = opts.cutFrom.range;
			for (let r = g.r1; r <= g.r2; r++) for (let c = g.c1; c <= g.c2; c++) cutChanges.push([cellKey(r, c), undefined]);
		}
		grid.forEach((row, sr) =>
			row.forEach((cell, sc) => {
				const [dr, dc] = opts.transpose ? [sc, sr] : [sr, sc];
				const r = at.r + dr;
				const c = at.c + dc;
				const prev = this.cell(s, r, c);
				const shifted = (f: string) => (origin && !opts.cutFrom ? shiftFormula(f, r - (origin.r + sr), c - (origin.c + sc)) : f);
				let out: Cell | undefined;
				if (mode === 'formats') out = prev || cell?.s ? { ...prev, s: cell?.s } : undefined;
				else if (!cell) out = mode === 'all' ? undefined : prev?.s ? { s: prev.s } : undefined;
				else if (mode === 'values') out = { v: cell.v, s: prev?.s };
				else if (mode === 'formulas') out = cell.f ? { f: shifted(cell.f), v: cell.v, s: prev?.s } : { v: cell.v, s: prev?.s };
				else {
					out = { ...cell };
					if (cell.f) out.f = shifted(cell.f);
				}
				changes.push([cellKey(r, c), out]);
			})
		);
		this.group(sheetId, () => {
			if (opts.cutFrom) {
				const same = opts.cutFrom.sheetId === sheetId;
				const keys = new Set(changes.map(([k]) => k));
				const cut = same ? cutChanges.filter(([k]) => !keys.has(k)) : cutChanges;
				if (cut.length) this.setCells(opts.cutFrom.sheetId, cut);
			}
			this.setCells(sheetId, changes);
		});
	}

	/** Plain text grid paste (from other apps): each value parsed like typed input. */
	pasteText(sheetId: string, at: { r: number; c: number }, rows: string[][]) {
		const s = this.sheet(sheetId);
		if (!s) return;
		const changes: ops.CellChange[] = [];
		rows.forEach((row, dr) =>
			row.forEach((text, dc) => {
				const r = at.r + dr;
				const c = at.c + dc;
				const prev = this.cell(s, r, c);
				const style = styleOf(this.wb, prev);
				const p = parseInput(text, this.locale, style.numFmt, { paste: true });
				const next: Cell = { s: prev?.s };
				if (p.f) next.f = p.f;
				else next.v = p.v;
				if (p.numFmt) next.s = styleIndex(this.wb, { ...style, numFmt: p.numFmt });
				changes.push([cellKey(r, c), next]);
			})
		);
		this.setCells(sheetId, changes);
	}

	// ---------- Sheets ----------

	addSheet(name: string) {
		let id = '';
		this.structural(this.wb.active, () => (id = ops.addSheet(this.wb, name).id));
		return id;
	}

	duplicateSheet(id: string, name: string) {
		this.structural(id, () => ops.duplicateSheet(this.wb, id, name));
	}

	renameSheet(id: string, name: string) {
		this.structural(id, () => ops.renameSheet(this.wb, id, name));
	}

	deleteSheet(id: string) {
		this.structural(this.wb.active, () => ops.deleteSheet(this.wb, id));
	}

	moveSheet(id: string, to: number) {
		this.structural(id, () => ops.moveSheet(this.wb, id, to));
	}

	// ---------- Queries ----------

	mergeAt(s: Sheet, r: number, c: number) {
		return mergeAt(s, r, c);
	}

	/** Values of the selection for the status bar (sum/average/count). */
	stats(s: Sheet, ranges: Range[]) {
		let sum = 0;
		let n = 0;
		let count = 0;
		const seen = new Set<number>();
		for (const g of this.clampRanges(s, ranges))
			for (const [k, cell] of s.cells) {
				if (seen.has(k)) continue;
				const r = keyRow(k);
				const c = keyCol(k);
				if (r < g.r1 || r > g.r2 || c < g.c1 || c > g.c2 || s.hidden.has(r)) continue;
				seen.add(k);
				const v: Value | undefined = cell.v;
				if (v === undefined || v === null || v === '') continue;
				count++;
				if (typeof v === 'number') {
					sum += v;
					n++;
				}
			}
		return { sum, avg: n ? sum / n : 0, nums: n, count };
	}
}
