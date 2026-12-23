<script lang="ts">
	// Virtualized DOM grid. A native scroll container provides scrollbars; a sticky viewport on top of it draws
	// headers and up to four panes (frozen corner / frozen rows / frozen columns / body), each translated by the
	// scroll offset. Only visible rows/columns are rendered.
	// Input goes through one textarea ("sink") that is always focused: typing starts editing (IME-safe),
	// arrows navigate, copy/paste events carry clipboard data.
	import { tick } from 'svelte';
	import { SvelteMap } from 'svelte/reactivity';
	import ObjectLayer from './ObjectLayer.svelte';
	import { chartData, type ChartData } from '../../sheets/charts.ts';
	import { anchorXY, insertImages, isImageFile, xyAnchor } from '../../sheets/objects.ts';
	import { urlFor } from '../../storage/blobs.ts';
	import type { CellImage, SheetObject } from '../../sheets/model.ts';
	import { cellKey, colName, keyCol, type Range } from '../../sheets/addr.ts';
	import type { Display } from '../../sheets/book.svelte.ts';
	import { editText } from '../../sheets/input.ts';
	import { nowText } from '../../sheets/actions.ts';
	import { highlightFormula } from '../../sheets/formula/highlight.ts';
	import { refFor } from '../../ai/chat-refs.ts';
	import { readableColor } from '../../sheets/contrast.ts';
	import { theme } from '../../client/theme.svelte.ts';
	import { FUNCTION_NAMES } from '../../sheets/formula/functions.ts';
	import { fnNameFor } from '../../sheets/formula/locale.ts';
	import FormulaAssist from './FormulaAssist.svelte';
	import FormulaText from './FormulaText.svelte';
	import { toggleAbsolute } from '../../sheets/formula/absolute.ts';
	import { CHIP_COLORS, checkboxToggle, isChecked, validationAt } from '../../sheets/validation.ts';
	import { describeRule } from '../../sheets/validation-text.ts';
	import ContextMenu, { type MenuAt } from '../ContextMenu.svelte';
	import { Axis } from '../../sheets/layout.ts';
	import { DEFAULT_COL_W, DEFAULT_ROW_H, sheetByName, type CellStyle } from '../../sheets/model.ts';
	import { ZOOM_STEPS, type SheetView } from '../../sheets/view.svelte.ts';
	import { i18n, t } from '../../i18n/index.svelte.ts';
	import { dep } from '../../client/dep.ts';

	let {
		view,
		readonly = false,
		oncontext,
		onfilter,
		onshortcut
	}: {
		view: SheetView;
		readonly?: boolean;
		oncontext: (e: MouseEvent, kind: 'cell' | 'row' | 'col') => void;
		onfilter: (col: number, x: number, y: number) => void;
		onshortcut: (e: KeyboardEvent) => boolean;
	} = $props();

	const HW = 46;
	const HH = 24;
	const book = $derived(view.book);

	let scroller = $state<HTMLDivElement>();
	let sink = $state<HTMLTextAreaElement>();
	let vw = $state(800);
	let vh = $state(600);
	let sx = $state(0);
	let sy = $state(0);

	type Live = { axis: 'row' | 'col'; index: number; size: number };
	let live = $state<Live | null>(null);

	// Shallow copy per revision: the Sheet object is mutated in place, a new reference makes dependents update.
	const sheet = $derived(dep(book.rev, { ...book.active }));
	const rows = $derived.by(() => {
		void book.rev;
		const sizes = live?.axis === 'row' ? new Map(sheet.rowHeights).set(live.index, live.size) : sheet.rowHeights;
		return new Axis(sheet.rows, DEFAULT_ROW_H, sizes, sheet.hidden);
	});
	const cols = $derived.by(() => {
		void book.rev;
		const sizes = live?.axis === 'col' ? new Map(sheet.colWidths).set(live.index, live.size) : sheet.colWidths;
		return new Axis(sheet.cols, DEFAULT_COL_W, sizes, sheet.hiddenCols);
	});
	/** User-hidden indices right before visible index i (or, for the last visible one, right after it). */
	function hiddenRunBefore(axis: 'row' | 'col', i: number): number[] | null {
		const set = axis === 'col' ? sheet.hiddenCols : sheet.hiddenRows;
		if (!set.size || set.has(i)) return null;
		const run: number[] = [];
		for (let j = i - 1; j >= 0 && set.has(j); j--) run.unshift(j);
		if (!run.length) {
			const n = axis === 'col' ? sheet.cols : sheet.rows;
			for (let j = i + 1; j < n && set.has(j); j++) run.push(j);
			if (!run.length || run[run.length - 1] !== n - 1) return null;
		}
		return run;
	}
	const fr = $derived(Math.min(sheet.freeze.rows, sheet.rows - 1));
	const fc = $derived(Math.min(sheet.freeze.cols, sheet.cols - 1));
	const fh = $derived(rows.offset(fr));
	const fw = $derived(cols.offset(fc));

	const EXTRA = 48; // room below the last row for "add rows"

	function range(a: number, b: number, axis: Axis) {
		const out: number[] = [];
		for (let i = a; i <= b; i++) if (!axis.isHidden(i)) out.push(i);
		return out;
	}
	// Visible window snapped to blocks: the cell lists are rebuilt only when scrolling crosses a block,
	// in between only the panes' transforms change (cheap).
	const RB = 8;
	const CB = 4;
	const r0 = $derived(Math.max(fr, Math.floor(rows.indexAt(fh + sy) / RB) * RB));
	const r1 = $derived(Math.min(rows.count - 1, (Math.floor(rows.indexAt(sy + vh - HH) / RB) + 1) * RB + RB));
	const c0 = $derived(Math.max(fc, Math.floor(cols.indexAt(fw + sx) / CB) * CB));
	const c1 = $derived(Math.min(cols.count - 1, (Math.floor(cols.indexAt(sx + vw - HW) / CB) + 1) * CB + CB));
	const bodyRows = $derived(range(r0, r1, rows));
	const bodyCols = $derived(range(c0, c1, cols));
	const frozenRows = $derived(range(0, fr - 1, rows));
	const frozenCols = $derived(range(0, fc - 1, cols));

	// ---------- Cells ----------

	/** `ow` = width the text may spill into (left-aligned text over empty neighbours); `nr` = hide right gridline. */
	type CellBox = { key: number; r: number; c: number; x: number; y: number; w: number; h: number; d: Display; filterBtn: boolean; ow?: number; nr?: boolean; img?: CellImage; val?: CellVal };
	/** Data validation look of a cell: checkbox, dropdown (chip color), invalid marker with its description. */
	type CellVal = { kind: 'checkbox' | 'list' | 'other'; checked?: boolean; chip?: string; invalid?: string };

	function cellVal(r: number, c: number): CellVal | undefined {
		if (!sheet.validations.length) return undefined;
		const check = book.checkCell(sheet, r, c);
		if (!check) return undefined;
		const rule = check.rule.rule;
		const invalid = check.ok ? undefined : check.rule.help || describeRule(rule, i18n.locale);
		if (rule.kind === 'checkbox') return { kind: 'checkbox', checked: isChecked(rule, book.cell(sheet, r, c)?.v), invalid };
		if (rule.kind === 'list' || rule.kind === 'listRange') {
			const text = book.text(sheet, r, c);
			let chip: string | undefined;
			if (text && rule.chips !== false && check.ok) {
				const items = book.listValues(sheet, rule);
				const i = items.findIndex((x) => x.toLocaleLowerCase() === text.toLocaleLowerCase());
				chip = rule.colors?.[items[i]] ?? CHIP_COLORS[Math.max(0, i) % CHIP_COLORS.length];
			}
			return { kind: 'list', chip, invalid };
		}
		return invalid ? { kind: 'other', invalid } : undefined;
	}

	let measureCtx: CanvasRenderingContext2D | null = null;
	const widthCache = new Map<string, number>();
	function textWidth(text: string, s: CellStyle) {
		const font = `${s.italic ? 'italic ' : ''}${s.bold ? '700 ' : ''}${s.size ? `${s.size}pt` : '10pt'} ${s.font ? `'${s.font}',` : ''}Arial, sans-serif`;
		const k = `${font}|${text}`;
		let w = widthCache.get(k);
		if (w === undefined) {
			measureCtx ??= document.createElement('canvas').getContext('2d');
			if (!measureCtx) return 0;
			measureCtx.font = font;
			w = measureCtx.measureText(text).width + 8;
			if (widthCache.size > 20_000) widthCache.clear();
			widthCache.set(k, w);
		}
		return w;
	}

	// Box objects are reused across block rebuilds while nothing changed (same revision and geometry), so the
	// keyed {#each} leaves existing cell DOM untouched.
	let cache = new Map<number, CellBox>();
	let cacheTag: unknown[] = [];
	/** Display of a cell; with "show formulas" (Ctrl+`) formulas are shown as typed, left-aligned. */
	function shown(s: typeof sheet, r: number, c: number) {
		const d = book.display(s, r, c);
		const f = view.showFormulas ? s.cells.get(cellKey(r, c))?.f : undefined;
		return f ? { ...d, text: editText({ f }, i18n.locale), align: 'left' as const, color: undefined } : d;
	}
	function cached(key: number, r: number, c: number, filterBtn: boolean): CellBox {
		const hit = cache.get(key);
		if (hit && hit.filterBtn === filterBtn) return hit;
		let d = shown(sheet, r, c);
		// Conditional formatting overlays the cell's own style (fill, text color, bold/italic/underline/strike).
		const cf = sheet.condFormats.length ? book.condStyle(sheet, r, c) : null;
		if (cf) {
			const extra = Object.fromEntries(Object.entries(cf).filter(([k, v]) => v !== undefined && k !== 'color'));
			d = { ...d, color: cf.color ?? d.color, style: { ...d.style, ...extra } };
		}
		const b: CellBox = { key, r, c, x: cols.offset(c), y: rows.offset(r), w: cols.size(c), h: rows.size(r), d, filterBtn, img: sheet.cells.get(key)?.img, val: cellVal(r, c) };
		cache.set(key, b);
		return b;
	}

	function boxes(rs: number[], cs: number[]): CellBox[] {
		const tag = [book.rev, rows, cols, sheet.id, i18n.locale, view.showFormulas];
		if (tag.some((x, i) => x !== cacheTag[i])) {
			cache = new Map();
			cacheTag = tag;
		}
		if (cache.size > 20_000) cache = new Map();
		const s = sheet;
		const out: CellBox[] = [];
		if (!rs.length || !cs.length) return out;
		const merges = s.merges.filter((m) => m.r1 <= rs[rs.length - 1] && m.r2 >= rs[0] && m.c1 <= cs[cs.length - 1] && m.c2 >= cs[0]);
		const covered = new Set<number>();
		for (const m of merges) for (let r = m.r1; r <= m.r2; r++) for (let c = m.c1; c <= m.c2; c++) covered.add(cellKey(r, c));
		const f = s.filter;
		const empty = (r: number, c: number) => {
			const cell = s.cells.get(cellKey(r, c));
			return !covered.has(cellKey(r, c)) && (!cell || ((cell.v === undefined || cell.v === null || cell.v === '') && !cell.f && !book.styleAt(s, r, c).fill));
		};
		for (const r of rs) {
			const row: CellBox[] = [];
			for (const c of cs) {
				const key = cellKey(r, c);
				if (covered.has(key)) continue;
				row.push(cached(key, r, c, !!f && r === f.range.r1 && c >= f.range.c1 && c <= f.range.c2));
			}
			// Text overflow into empty cells to the right (like Excel/Sheets).
			const ows: (number | undefined)[] = row.map(() => undefined);
			const nrs: boolean[] = row.map(() => false);
			for (let i = 0; i < row.length; i++) {
				const b = row[i];
				if (!b.d.text || b.d.align !== 'left' || b.d.style.wrap || b.filterBtn || typeof book.cell(s, b.r, b.c)?.v !== 'string') continue;
				const need = textWidth(b.d.text, b.d.style);
				if (need <= b.w) continue;
				let ow = b.w;
				let j = i + 1;
				while (ow < need && j < row.length && row[j].c === row[j - 1].c + 1 && empty(b.r, row[j].c) && !(f && b.r === f.range.r1)) {
					ow += row[j].w;
					nrs[j - 1] = true;
					j++;
				}
				if (ow > b.w) ows[i] = ow;
			}
			for (let i = 0; i < row.length; i++) {
				const b = row[i];
				if (b.ow !== ows[i] || !!b.nr !== nrs[i]) {
					row[i] = { ...b, ow: ows[i], nr: nrs[i] || undefined };
					cache.set(b.key, row[i]);
				}
			}
			out.push(...row);
		}
		for (const m of merges) {
			const key = cellKey(m.r1, m.c1);
			out.push({
				key,
				r: m.r1,
				c: m.c1,
				x: cols.offset(m.c1),
				y: rows.offset(m.r1),
				w: cols.offset(m.c2 + 1) - cols.offset(m.c1),
				h: rows.offset(m.r2 + 1) - rows.offset(m.r1),
				d: shown(s, m.r1, m.c1),
				filterBtn: false,
				img: s.cells.get(key)?.img
			});
		}
		return out;
	}

	const bodyBoxes = $derived(boxes(bodyRows, bodyCols));
	const topBoxes = $derived(boxes(frozenRows, bodyCols));
	const leftBoxes = $derived(boxes(bodyRows, frozenCols));
	const cornerBoxes = $derived(boxes(frozenRows, frozenCols));

	// ---------- Floating objects and cell images ----------

	/** blobId → object URL (loaded on demand from IndexedDB). */
	const urls = new SvelteMap<string, string>();
	const loading = new Set<string>();
	function want(blobId: string) {
		if (urls.has(blobId) || loading.has(blobId)) return;
		loading.add(blobId);
		void urlFor(blobId).then((u) => {
			loading.delete(blobId);
			if (u) urls.set(blobId, u);
		});
	}
	$effect(() => {
		void book.rev;
		for (const o of sheet.objects) if (o.kind === 'image') want(o.blobId);
		for (const list of [bodyBoxes, topBoxes, leftBoxes, cornerBoxes]) for (const b of list) if (b.img) want(b.img.blobId);
	});

	/** Objects drawn in each pane: by where their anchor cell is (frozen rows/cols stay frozen). */
	const paneObjects = $derived.by(() => {
		void book.rev;
		const out: Record<string, SheetObject[]> = { body: [], top: [], left: [], corner: [] };
		for (const o of sheet.objects) {
			const top = o.anchor.r < fr;
			const left = o.anchor.c < fc;
			out[top && left ? 'corner' : top ? 'top' : left ? 'left' : 'body'].push(o);
		}
		return out;
	});

	const dataCache = new Map<string, { rev: number; data: ChartData }>();
	function dataFor(o: SheetObject): ChartData {
		if (o.kind !== 'chart') return { labels: [], series: [] };
		const key = `${o.id}|${o.type}|${JSON.stringify(o.source)}|${i18n.locale}`;
		const hit = dataCache.get(key);
		if (hit && hit.rev === book.rev) return hit.data;
		const data = chartData(book.wb, o, (s, r, c) => book.text(s, r, c));
		// Same values as before → same object, so the chart does not redraw.
		const same = hit && JSON.stringify(hit.data) === JSON.stringify(data);
		const out = same ? hit!.data : data;
		dataCache.set(key, { rev: book.rev, data: out });
		return out;
	}

	function moveObject(id: string, dx: number, dy: number) {
		const o = book.object(sheet.id, id);
		if (!o) return;
		const p = anchorXY(o.anchor, rows, cols);
		book.updateObject(sheet.id, id, { anchor: xyAnchor(p.x + dx, p.y + dy, rows, cols) });
	}

	function cloneObject(o: SheetObject, at: { r: number; c: number }): SheetObject {
		const c = structuredClone($state.snapshot(o)) as SheetObject;
		c.id = crypto.randomUUID();
		c.anchor = { r: at.r, c: at.c, dx: 8, dy: 8 };
		return c;
	}

	function onDrop(e: DragEvent) {
		const files = [...(e.dataTransfer?.files ?? [])].filter(isImageFile);
		if (!files.length || readonly) return;
		e.preventDefault();
		e.stopPropagation();
		const h = hit(e.clientX, e.clientY);
		void insertImages(view, files, h.area === 'cell' ? { r: h.r, c: h.c } : undefined);
	}

	const panes = $derived(
		[
			{ id: 'body', list: bodyBoxes, left: HW + fw, top: HH + fh, w: Math.max(0, vw - HW - fw), h: Math.max(0, vh - HH - fh), tx: -(fw + sx), ty: -(fh + sy) },
			{ id: 'top', list: topBoxes, left: HW + fw, top: HH, w: Math.max(0, vw - HW - fw), h: fh, tx: -(fw + sx), ty: 0 },
			{ id: 'left', list: leftBoxes, left: HW, top: HH + fh, w: fw, h: Math.max(0, vh - HH - fh), tx: 0, ty: -(fh + sy) },
			{ id: 'corner', list: cornerBoxes, left: HW, top: HH, w: fw, h: fh, tx: 0, ty: 0 }
		].filter((p) => p.w > 0 && p.h > 0)
	);

	const BORDER_W: Record<string, string> = { thin: '1px solid', medium: '2px solid', thick: '3px solid', dashed: '1px dashed', dotted: '1px dotted', double: '3px double' };
	const borderCss = (b: { style: string; color?: string } | undefined) => (b ? `${BORDER_W[b.style] ?? '1px solid'} ${b.color ?? '#000'}` : '');

	// Theme text / grid colors (app.css tokens), re-read when the theme changes: cell text that would not read on its
	// background (light fill in the dark theme, black text on the dark grid…) is shown black or white instead.
	const ink = $derived.by(() => {
		void theme.resolved;
		const cs = getComputedStyle(document.documentElement);
		return { surface: cs.getPropertyValue('--c-surface').trim() || '#ffffff', fg: cs.getPropertyValue('--c-fg').trim() || '#000000' };
	});
	const textColor = (s: CellStyle, color: string | undefined) => readableColor(color ?? s.color, s.fill, ink.surface, ink.fg);

	const cssCache = new Map<string, string>();
	function styleCss(s: CellStyle, align: string, color: string | undefined): string {
		const key = `${JSON.stringify(s)}|${align}|${color ?? ''}|${ink.surface}|${ink.fg}`;
		const hit = cssCache.get(key);
		if (hit) return hit;
		const p: string[] = [];
		if (s.bold) p.push('font-weight:700');
		if (s.italic) p.push('font-style:italic');
		const deco = [s.underline && 'underline', s.strike && 'line-through'].filter(Boolean).join(' ');
		if (deco) p.push(`text-decoration:${deco}`);
		const shown = textColor(s, color);
		if (shown) p.push(`color:${shown}`);
		if (s.fill) p.push(`background:${s.fill}`);
		if (s.font) p.push(`font-family:'${s.font}',Arial,sans-serif`);
		if (s.size) p.push(`font-size:${s.size}pt`);
		p.push(`justify-content:${align === 'center' ? 'center' : align === 'right' ? 'flex-end' : 'flex-start'}`);
		p.push(`text-align:${align}`);
		p.push(`align-items:${s.vAlign === 'top' ? 'flex-start' : s.vAlign === 'middle' ? 'center' : 'flex-end'}`);
		if (s.wrap) p.push('white-space:pre-wrap;word-break:break-word');
		if (s.border?.top) p.push(`border-top:${borderCss(s.border.top)}`);
		if (s.border?.left) p.push(`border-left:${borderCss(s.border.left)}`);
		if (s.border?.right) p.push(`border-right:${borderCss(s.border.right)}`);
		if (s.border?.bottom) p.push(`border-bottom:${borderCss(s.border.bottom)}`);
		const css = p.join(';');
		cssCache.set(key, css);
		return css;
	}

	// ---------- Selection geometry ----------

	function rectOf(g: Range) {
		const r2 = Math.min(g.r2, rows.count - 1);
		const c2 = Math.min(g.c2, cols.count - 1);
		return { x: cols.offset(g.c1), y: rows.offset(g.r1), w: cols.offset(c2 + 1) - cols.offset(g.c1), h: rows.offset(r2 + 1) - rows.offset(g.r1) };
	}

	const activeRect = $derived.by(() => {
		void book.rev;
		const { r, c } = view.active;
		const m = book.mergeAt(sheet, r, c);
		return rectOf(m ?? { r1: r, c1: c, r2: r, c2: c });
	});
	const selRects = $derived(view.ranges.map((g) => rectOf(g)));
	const primaryRect = $derived(selRects[selRects.length - 1]);
	const multi = $derived(view.ranges.length > 1 || view.primary.r1 !== view.primary.r2 || view.primary.c1 !== view.primary.c2);

	// References of the formula being typed, outlined in the same colors as in its text (FormulaText).
	// Without a formula being typed: the references written in the assistant chat (unprefixed = the shown sheet).
	const refRects = $derived.by(() => {
		const e = view.edit;
		const formula = !!e && e.text.startsWith('=');
		if (!formula && !view.chatText) return [];
		const editSheet = formula ? book.sheet(e!.sheetId) : sheet;
		const seen = new Set<string>();
		return highlightFormula(formula ? e!.text : view.chatText, !formula)
			.refs.filter((r) => !seen.has(r.key) && (seen.add(r.key), true))
			.filter((r) => (r.sheet ? sheetByName(book.wb, r.sheet)?.id === sheet.id : editSheet?.id === sheet.id))
			.map((r) => ({ ...rectOf(book.clampRanges(sheet, [r.range])[0] ?? r.range), color: r.color }));
	});
	/** The cell editor draws its formula colored (text layer under the transparent textarea). */
	const colorEdit = $derived(!!view.edit && view.edit.from === 'cell' && view.edit.text.startsWith('='));

	let fillTarget = $state<Range | null>(null);
	const fillRect = $derived(fillTarget ? rectOf(fillTarget) : null);

	const inSel = (axis: 'row' | 'col', i: number) => view.ranges.some((g) => (axis === 'row' ? i >= g.r1 && i <= g.r2 : i >= g.c1 && i <= g.c2));
	const fullSel = (axis: 'row' | 'col', i: number) => view.ranges.some((g) => (axis === 'row' ? view.isWholeRows(g) && i >= g.r1 && i <= g.r2 : view.isWholeCols(g) && i >= g.c1 && i <= g.c2));

	// Screen position of a content coordinate (accounts for frozen panes).
	const screenX = (c: number, x: number) => HW + x - (c >= fc ? sx : 0);
	const screenY = (r: number, y: number) => HH + y - (r >= fr ? sy : 0);

	// ---------- Scrolling ----------

	let raf = 0;
	// A zoom change can move or clamp the scroll position without a scroll event: re-read it (and the viewport).
	$effect(() => {
		void view.zoom;
		const el = scroller;
		if (!el) return;
		requestAnimationFrame(() => {
			sx = el.scrollLeft;
			sy = el.scrollTop;
			vw = el.clientWidth;
			vh = el.clientHeight;
		});
	});

	function onScroll() {
		if (raf) return;
		raf = requestAnimationFrame(() => {
			raf = 0;
			if (!scroller) return;
			sx = scroller.scrollLeft;
			sy = scroller.scrollTop;
		});
	}

	// Ctrl+wheel zooms the grid (non-passive so the browser page zoom does not kick in).
	$effect(() => {
		const el = scroller;
		if (!el) return;
		const onWheel = (e: WheelEvent) => {
			if (!(e.ctrlKey || e.metaKey)) return;
			e.preventDefault();
			view.setZoom(view.zoom * (e.deltaY < 0 ? 1.1 : 1 / 1.1));
		};
		el.addEventListener('wheel', onWheel, { passive: false });
		return () => el.removeEventListener('wheel', onWheel);
	});

	$effect(() => {
		if (!scroller) return;
		const ro = new ResizeObserver(() => {
			vw = scroller!.clientWidth;
			vh = scroller!.clientHeight;
		});
		ro.observe(scroller);
		return () => ro.disconnect();
	});

	// Scroll the active cell into view when asked.
	$effect(() => {
		void view.reveal;
		void tick().then(() => {
			if (!scroller) return;
			const { r, c } = view.edit ? view.edit : view.active;
			const x = cols.offset(c);
			const y = rows.offset(r);
			const w = cols.size(c);
			const h = rows.size(r);
			if (c >= fc) {
				const left = x - fw;
				const viewW = vw - HW - fw;
				if (left < scroller.scrollLeft) scroller.scrollLeft = left;
				else if (left + w > scroller.scrollLeft + viewW) scroller.scrollLeft = left + w - viewW;
			}
			if (r >= fr) {
				const top = y - fh;
				const viewH = vh - HH - fh;
				if (top < scroller.scrollTop) scroller.scrollTop = top;
				else if (top + h > scroller.scrollTop + viewH) scroller.scrollTop = top + h - viewH;
			}
		});
	});

	// ---------- Focus / editor sink ----------

	$effect(() => {
		void view.focusTick;
		queueMicrotask(() => sink?.focus({ preventScroll: true }));
	});

	// Keep the textarea content in sync with the edit text when it changes elsewhere (formula bar, F2).
	$effect(() => {
		const e = view.edit;
		if (!sink) return;
		if (!e) {
			if (sink.value) sink.value = '';
			return;
		}
		if (sink.value !== e.text && document.activeElement !== sink) sink.value = e.text;
		else if (sink.value !== e.text && e.from === 'cell' && !composing) {
			sink.value = e.text;
			sink.setSelectionRange(e.text.length, e.text.length);
		}
	});

	let composing = false;

	const editRect = $derived.by(() => {
		const e = view.edit;
		const { r, c } = e ?? view.active;
		const m = book.mergeAt(sheet, r, c);
		const g = rectOf(m ?? { r1: r, c1: c, r2: r, c2: c });
		return { x: screenX(c, g.x), y: screenY(r, g.y), w: g.w, h: g.h };
	});
	// The typing sink sits on the active cell, but while not editing it never leaves the visible grid: the browser
	// clips it, yet the OS still draws its text caret (and Windows' text cursor indicator, a colored dot) at its
	// position — over the toolbar when the active cell was scrolled out of view.
	const sinkAt = $derived(
		view.edit ? { x: editRect.x, y: editRect.y } : { x: Math.min(Math.max(editRect.x, HW), Math.max(HW, vw - 8)), y: Math.min(Math.max(editRect.y, HH), Math.max(HH, vh - 8)) }
	);
	// Active cell out of view and not editing: no caret at all (read-only fields have none, and are not announced as
	// text input), so no dot anywhere. The first key makes the sink editable again before its default action runs.
	const caretHidden = $derived(!view.edit && (editRect.x < HW || editRect.y < HH || editRect.x + 4 > vw || editRect.y + 4 > vh));
	$effect(() => {
		if (sink) sink.readOnly = readonly || caretHidden;
	});
	/** Called at the start of every key on the sink: typing into a hidden active cell must still work. */
	function wakeSink() {
		if (!sink || readonly || !sink.readOnly) return;
		sink.readOnly = false;
		// Back to read-only after the key if the active cell is still out of view (the effect does not re-run when
		// caretHidden stays true).
		requestAnimationFrame(() => {
			if (sink && !readonly && caretHidden && !view.edit) sink.readOnly = true;
		});
	}
	// Editor grows with its text: CSS field-sizing where supported (Chromium), measured width/height elsewhere (Firefox, Safari).
	const fieldSizing = typeof CSS !== 'undefined' && CSS.supports?.('field-sizing', 'content');
	const editSize = $derived.by(() => {
		const e = view.edit;
		if (!e) return '';
		if (fieldSizing) return 'field-sizing:content;';
		const s = book.styleAt(sheet, e.r, e.c);
		const lines = e.text.split('\n');
		const w = Math.max(editRect.w + 1, ...lines.map((l) => textWidth(l, s) + 6));
		const lineH = (((s.size ?? 10) * 96) / 72) * 1.25;
		const h = Math.max(editRect.h + 1, lines.length * lineH + 6);
		return `width:${Math.ceil(w)}px;height:${Math.ceil(h)}px;`;
	});

	const editStyle = $derived.by(() => {
		void book.rev;
		const e = view.edit;
		if (!e) return '';
		const s = book.styleAt(sheet, e.r, e.c);
		const p: string[] = [];
		if (s.bold) p.push('font-weight:700');
		if (s.italic) p.push('font-style:italic');
		if (s.font) p.push(`font-family:'${s.font}',Arial,sans-serif`);
		if (s.size) p.push(`font-size:${s.size}pt`);
		if (s.fill) p.push(`background:${s.fill}`);
		const shown = textColor(s, undefined);
		if (shown) p.push(`color:${shown}`);
		return p.join(';');
	});

	// Function names in the UI language (es: SUMA, BUSCARV…; untranslated ones stay in English).
	const fnNames = $derived(i18n.locale === 'es' ? [...new Set(FUNCTION_NAMES.map((n) => fnNameFor(n, 'es')))].sort() : FUNCTION_NAMES);
	const argSep = $derived(i18n.locale === 'es' ? ';' : ',');

	// Suggestions and the function help card while typing a formula (FormulaAssist).
	let caret = $state(0);
	let assist = $state<ReturnType<typeof FormulaAssist>>();
	const sheetNames = $derived((void book.rev, book.wb.sheets.map((s) => s.name)));
	const trackCaret = () => sink && (caret = sink.selectionStart ?? 0);
	function applyAssist(next: { text: string; caret: number }) {
		const e = view.edit;
		if (!e || !sink) return;
		e.text = next.text;
		sink.value = next.text;
		sink.setSelectionRange(next.caret, next.caret);
		caret = next.caret;
	}

	// ---------- Checkboxes and dropdowns (data validation) ----------

	/** Toggles every checkbox cell of the selection to the opposite of the active cell (like Sheets). */
	function toggleChecks() {
		if (readonly) return;
		const s = sheet;
		const active = validationAt(s.validations, view.active.r, view.active.c);
		const target = active?.rule.kind === 'checkbox' ? !isChecked(active.rule, book.cell(s, view.active.r, view.active.c)?.v) : true;
		const changes: [number, import('../../sheets/model.ts').Cell | undefined][] = [];
		for (const g of book.clampRanges(s, view.ranges))
			for (let r = g.r1; r <= g.r2; r++)
				for (let c = g.c1; c <= g.c2; c++) {
					const rule = validationAt(s.validations, r, c)?.rule;
					if (rule?.kind !== 'checkbox') continue;
					const prev = book.cell(s, r, c);
					if (isChecked(rule, prev?.v) === target) continue;
					changes.push([cellKey(r, c), { ...prev, f: undefined, v: checkboxToggle(rule, prev?.v) }]);
				}
		book.setCells(s.id, changes);
	}

	let dropdown = $state<{ at: MenuAt; r: number; c: number; items: string[]; current: string } | null>(null);

	function openDropdown(r: number, c: number) {
		const rule = validationAt(sheet.validations, r, c)?.rule;
		if (!rule || readonly) return;
		const el = scroller?.parentElement?.querySelector<HTMLElement>(`.cell[aria-rowindex="${r + 1}"][aria-colindex="${c + 1}"]`);
		const rect = el?.getBoundingClientRect();
		view.select({ r, c });
		dropdown = { at: { x: rect?.left ?? 100, y: rect?.bottom ?? 100 }, r, c, items: book.listValues(sheet, rule), current: book.text(sheet, r, c) };
	}

	function pickItem(item: string) {
		const d = dropdown;
		dropdown = null;
		if (!d) return;
		book.setInput(sheet.id, d.r, d.c, item);
		view.focusTick++;
	}

	// ---------- Hit testing ----------

	type Hit = { area: 'corner' | 'col' | 'row' | 'cell' | 'none'; r: number; c: number; edge: boolean };

	function hit(clientX: number, clientY: number): Hit {
		// CSS zoom: the scroller's content is in unzoomed px, the pointer in screen px.
		const rect = scroller!.getBoundingClientRect();
		const z = view.zoom;
		const x = (clientX - rect.left) / z;
		const y = (clientY - rect.top) / z;
		if (x > vw || y > vh) return { area: 'none', r: 0, c: 0, edge: false };
		const cx = x - HW < fw ? x - HW : x - HW + sx;
		const cy = y - HH < fh ? y - HH : y - HH + sy;
		const c = cols.indexAt(cx);
		const r = rows.indexAt(cy);
		if (x < HW && y < HH) return { area: 'corner', r: 0, c: 0, edge: false };
		if (y < HH) {
			// Near the right edge of a column (or left edge = previous column's right edge)?
			const right = cols.offset(c + 1);
			const left = cols.offset(c);
			if (Math.abs(cx - right) <= 4) return { area: 'col', r: 0, c, edge: true };
			if (c > 0 && Math.abs(cx - left) <= 4) return { area: 'col', r: 0, c: c - 1, edge: true };
			return { area: 'col', r: 0, c, edge: false };
		}
		if (x < HW) {
			const bottom = rows.offset(r + 1);
			const top = rows.offset(r);
			if (Math.abs(cy - bottom) <= 3) return { area: 'row', r, c: 0, edge: true };
			if (r > 0 && Math.abs(cy - top) <= 3) return { area: 'row', r: prevVisible(r), c: 0, edge: true };
			return { area: 'row', r, c: 0, edge: false };
		}
		return { area: 'cell', r, c, edge: false };
	}

	function prevVisible(r: number) {
		let p = r - 1;
		while (p > 0 && rows.isHidden(p)) p--;
		return Math.max(0, p);
	}

	// ---------- Pointer interaction ----------

	type Drag =
		| { kind: 'select'; pointerId: number }
		| { kind: 'rows' | 'cols'; pointerId: number }
		| { kind: 'resize'; axis: 'row' | 'col'; index: number; start: number; startSize: number; pointerId: number }
		| { kind: 'fill'; source: Range; pointerId: number }
		| { kind: 'pick'; axis: 'cell' | 'row' | 'col'; start: { r: number; c: number }; insertAt: number; insertLen: number; pointerId: number }
		| { kind: 'chat'; start: { r: number; c: number }; ref: string; pointerId: number }
		| { kind: 'touch'; x: number; y: number; hit: Hit; pointerId: number };

	let drag = $state.raw<Drag | null>(null);
	let lastPointer = { x: 0, y: 0 };
	let autoTimer: ReturnType<typeof setInterval> | undefined;

	function down(e: PointerEvent) {
		if (e.button === 2) return; // context menu handles it
		const target = e.target as HTMLElement;
		if (target.closest('[data-filter-btn]') || target.closest('[data-add-rows]') || target.closest('[data-unhide]') || target.closest('[data-cell-check]') || target.closest('[data-dropdown]') || target.closest('[data-fn-list]') || target.closest('[data-object]')) return;
		view.object = null;
		const h = hit(e.clientX, e.clientY);
		if (h.area === 'none') return;
		lastPointer = { x: e.clientX, y: e.clientY };
		if (e.pointerType === 'touch' && h.area === 'cell') {
			drag = { kind: 'touch', x: e.clientX, y: e.clientY, hit: h, pointerId: e.pointerId };
			return; // let the browser scroll; select on pointerup if it was a tap
		}
		e.preventDefault();
		// Assistant chat "@": the click / drag gives a reference to the chat; the grid selection does not change.
		if (view.chatPick && !view.edit && h.area === 'cell') {
			const ref = refFor({ r1: h.r, c1: h.c, r2: h.r, c2: h.c }, sheet.name, view.chatPick.home);
			drag = { kind: 'chat', start: { r: h.r, c: h.c }, ref, pointerId: e.pointerId };
			view.pick = { r1: h.r, c1: h.c, r2: h.r, c2: h.c };
			view.chatPick.onref(ref, false);
			capture(e);
			return;
		}
		// Picking a reference while typing a formula.
		if (view.edit && h.area === 'cell' && sink && view.canPickRef(sink.value.slice(0, sink.selectionStart ?? sink.value.length))) {
			const ref = refText(h.r, h.c);
			const pos = sink.selectionStart ?? sink.value.length;
			insertRef(pos, 0, ref);
			drag = { kind: 'pick', axis: 'cell', start: { r: h.r, c: h.c }, insertAt: pos, insertLen: ref.length, pointerId: e.pointerId };
			view.pick = { r1: h.r, c1: h.c, r2: h.r, c2: h.c };
			capture(e);
			return;
		}
		// Same with the row / column headers: whole rows (2:2, 2:5) or columns (B:B, B:D).
		if (view.edit && (h.area === 'row' || h.area === 'col') && !h.edge && sink && view.canPickRef(sink.value.slice(0, sink.selectionStart ?? sink.value.length))) {
			const axis = h.area;
			const g = pickRange(axis, h, h);
			const ref = pickText(axis, g);
			const pos = sink.selectionStart ?? sink.value.length;
			insertRef(pos, 0, ref);
			drag = { kind: 'pick', axis, start: { r: h.r, c: h.c }, insertAt: pos, insertLen: ref.length, pointerId: e.pointerId };
			view.pick = g;
			capture(e);
			return;
		}
		if (view.edit) {
			if (h.area === 'cell' && h.r === view.edit.r && h.c === view.edit.c) return;
			view.commit();
		}
		if (h.area === 'corner') {
			view.selectAll();
			view.focusTick++;
			return;
		}
		if (h.area === 'col') {
			if (h.edge && !readonly) {
				drag = { kind: 'resize', axis: 'col', index: h.c, start: e.clientX, startSize: cols.size(h.c), pointerId: e.pointerId };
				live = { axis: 'col', index: h.c, size: cols.size(h.c) };
			} else {
				view.selectCols(h.c, h.c, e.shiftKey);
				drag = { kind: 'cols', pointerId: e.pointerId };
			}
			capture(e);
			view.focusTick++;
			return;
		}
		if (h.area === 'row') {
			if (h.edge && !readonly) {
				drag = { kind: 'resize', axis: 'row', index: h.r, start: e.clientY, startSize: rows.size(h.r), pointerId: e.pointerId };
				live = { axis: 'row', index: h.r, size: rows.size(h.r) };
			} else {
				view.selectRows(h.r, h.r, e.shiftKey);
				drag = { kind: 'rows', pointerId: e.pointerId };
			}
			capture(e);
			view.focusTick++;
			return;
		}
		view.select({ r: h.r, c: h.c }, { extend: e.shiftKey, add: e.ctrlKey || e.metaKey });
		drag = { kind: 'select', pointerId: e.pointerId };
		capture(e);
		view.focusTick++;
	}

	function capture(e: PointerEvent) {
		(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
		clearInterval(autoTimer);
		autoTimer = setInterval(autoScroll, 50);
	}

	function autoScroll() {
		if (!drag || !scroller || drag.kind === 'resize' || drag.kind === 'touch') return;
		const r0 = scroller.getBoundingClientRect();
		const z = view.zoom;
		// Work in the content's unzoomed px.
		const rect = { left: r0.left / z, top: r0.top / z };
		const x = lastPointer.x / z;
		const y = lastPointer.y / z;
		let dx = 0;
		let dy = 0;
		const pickAxis = drag.kind === 'pick' ? drag.axis : null;
		if (drag.kind !== 'rows' && pickAxis !== 'row') {
			if (x > rect.left + vw - 10) dx = Math.min(60, x - (rect.left + vw - 10));
			else if (x < rect.left + HW + fw && sx > 0) dx = -Math.min(60, rect.left + HW + fw - x);
		}
		if (drag.kind !== 'cols' && pickAxis !== 'col') {
			if (y > rect.top + vh - 10) dy = Math.min(60, y - (rect.top + vh - 10));
			else if (y < rect.top + HH + fh && sy > 0) dy = -Math.min(60, rect.top + HH + fh - y);
		}
		if (dx || dy) {
			scroller.scrollLeft += dx;
			scroller.scrollTop += dy;
			moveTo(x, y);
		}
	}

	function move(e: PointerEvent) {
		lastPointer = { x: e.clientX, y: e.clientY };
		if (!drag) {
			// Cursor feedback for resize edges.
			const h = hit(e.clientX, e.clientY);
			const el = e.currentTarget as HTMLElement;
			el.style.cursor = h.edge && !readonly ? (h.area === 'col' ? 'col-resize' : 'row-resize') : h.area === 'cell' ? 'cell' : 'default';
			return;
		}
		if (drag.kind === 'touch') return;
		moveTo(e.clientX, e.clientY);
	}

	function moveTo(clientX: number, clientY: number) {
		if (!drag) return;
		if (drag.kind === 'resize') {
			const delta = (drag.axis === 'col' ? clientX - drag.start : clientY - drag.start) / view.zoom;
			live = { axis: drag.axis, index: drag.index, size: Math.max(drag.axis === 'col' ? 20 : 12, drag.startSize + delta) };
			return;
		}
		const sr = scroller!.getBoundingClientRect();
		const h = hit(Math.min(clientX, sr.left + (vw - 2) * view.zoom), Math.min(clientY, sr.top + (vh - 2) * view.zoom));
		if (drag.kind === 'select') view.select({ r: h.r, c: h.c }, { extend: true });
		else if (drag.kind === 'rows') view.selectRows(view.anchor.r, h.r, true);
		else if (drag.kind === 'cols') view.selectCols(view.anchor.c, h.c, true);
		else if (drag.kind === 'fill') {
			const s = drag.source;
			const dr = h.r > s.r2 ? h.r - s.r2 : h.r < s.r1 ? h.r - s.r1 : 0;
			const dc = h.c > s.c2 ? h.c - s.c2 : h.c < s.c1 ? h.c - s.c1 : 0;
			if (!dr && !dc) fillTarget = null;
			else if (Math.abs(dr) >= Math.abs(dc)) fillTarget = dr > 0 ? { ...s, r2: h.r } : { ...s, r1: h.r };
			else fillTarget = dc > 0 ? { ...s, c2: h.c } : { ...s, c1: h.c };
		} else if (drag.kind === 'chat') {
			const g = { r1: Math.min(drag.start.r, h.r), c1: Math.min(drag.start.c, h.c), r2: Math.max(drag.start.r, h.r), c2: Math.max(drag.start.c, h.c) };
			view.pick = g;
			const ref = refFor(g, sheet.name, view.chatPick?.home ?? sheet.name);
			if (ref !== drag.ref) {
				drag.ref = ref;
				view.chatPick?.onref(ref, false);
			}
		} else if (drag.kind === 'pick') {
			const g = pickRange(drag.axis, drag.start, h);
			view.pick = g;
			const ref = pickText(drag.axis, g);
			insertRef(drag.insertAt, drag.insertLen, ref);
			drag.insertLen = ref.length;
		}
	}

	function up(e: PointerEvent) {
		clearInterval(autoTimer);
		const d = drag;
		drag = null;
		if (!d) return;
		if (d.kind === 'touch') {
			if (Math.hypot(e.clientX - d.x, e.clientY - d.y) < 8) {
				if (view.edit) view.commit();
				view.select({ r: d.hit.r, c: d.hit.c });
				view.focusTick++;
			}
			return;
		}
		if (d.kind === 'chat') {
			// Focus goes back to the chat (the callback), not to the grid.
			view.pick = null;
			view.chatPick?.onref(d.ref, true);
			return;
		}
		if (d.kind === 'resize') {
			const size = live?.size;
			live = null;
			if (size !== undefined) {
				const sel = d.axis === 'col' ? view.isWholeCols() && view.indices('col').includes(d.index) : view.isWholeRows() && view.indices('row').includes(d.index);
				book.resize(sheet.id, d.axis, sel ? view.indices(d.axis) : [d.index], size);
			}
		} else if (d.kind === 'fill') {
			const target = fillTarget;
			fillTarget = null;
			if (target && !readonly) {
				book.fill(sheet.id, d.source, target);
				view.selectRange(target, view.active);
			}
		} else if (d.kind === 'pick') {
			view.pick = null;
			sink?.focus();
		}
		view.focusTick++;
	}

	function fillDown(e: PointerEvent) {
		if (readonly) return;
		e.preventDefault();
		e.stopPropagation();
		if (view.edit) view.commit();
		drag = { kind: 'fill', source: { ...view.primary }, pointerId: e.pointerId };
		(scroller!.querySelector('[data-viewport]') as HTMLElement).setPointerCapture(e.pointerId);
		clearInterval(autoTimer);
		autoTimer = setInterval(autoScroll, 50);
	}

	/** Range picked from `a` to `b`: cells, or whole rows / columns when the pick started on a header. */
	function pickRange(axis: 'cell' | 'row' | 'col', a: { r: number; c: number }, b: { r: number; c: number }) {
		const r1 = Math.min(a.r, b.r), r2 = Math.max(a.r, b.r), c1 = Math.min(a.c, b.c), c2 = Math.max(a.c, b.c);
		if (axis === 'row') return { r1, c1: 0, r2, c2: sheet.cols - 1 };
		if (axis === 'col') return { r1: 0, c1, r2: sheet.rows - 1, c2 };
		return { r1, c1, r2, c2 };
	}

	/** A1 text of a picked range: B2, B2:C5, 2:2, 2:5, B:B, B:D (other sheet → prefixed). */
	function pickText(axis: 'cell' | 'row' | 'col', g: { r1: number; c1: number; r2: number; c2: number }) {
		const e = view.edit;
		const prefix = e && e.sheetId !== sheet.id ? `${quote(sheet.name)}!` : '';
		if (axis === 'row') return `${prefix}${g.r1 + 1}:${g.r2 + 1}`;
		if (axis === 'col') return `${prefix}${colName(g.c1)}:${colName(g.c2)}`;
		return g.r1 === g.r2 && g.c1 === g.c2 ? refText(g.r1, g.c1) : `${refText(g.r1, g.c1)}:${colName(g.c2)}${g.r2 + 1}`;
	}

	function refText(r: number, c: number) {
		const e = view.edit;
		const prefix = e && e.sheetId !== sheet.id ? `${quote(sheet.name)}!` : '';
		return `${prefix}${colName(c)}${r + 1}`;
	}
	const quote = (n: string) => (/^[A-Za-z_][A-Za-z0-9_.]*$/.test(n) ? n : `'${n.replace(/'/g, "''")}'`);

	function insertRef(at: number, len: number, ref: string) {
		const e = view.edit;
		if (!e || !sink) return;
		e.text = e.text.slice(0, at) + ref + e.text.slice(at + len);
		sink.value = e.text;
		sink.setSelectionRange(at + ref.length, at + ref.length);
	}

	function dbl(e: MouseEvent) {
		const h = hit(e.clientX, e.clientY);
		if (h.area === 'col' && h.edge && !readonly) autofit('col', h.c);
		else if (h.area === 'row' && h.edge && !readonly) autofitRow(h.r);
		else if (h.area === 'cell' && !readonly) {
			view.select({ r: h.r, c: h.c });
			view.startEdit(null, 'edit');
			view.focusTick++;
		}
	}

	/** Row height that fits wrapped or multi-line text (default height when nothing needs more). */
	function autofitRow(r: number) {
		const rowsSel = view.isWholeRows() && view.indices('row').includes(r) ? view.indices('row') : [r];
		book.group(sheet.id, () => {
			for (const row of rowsSel) {
				let max = 0;
				for (const [k] of sheet.cells) {
					if (Math.floor(k / 16384) !== row) continue;
					const c = k % 16384;
					const d = book.display(sheet, row, c);
					if (!d.text) continue;
					const pt = d.style.size ?? 10;
					const lineH = (pt * 96) / 72 * 1.25;
					const w = Math.max(10, cols.size(c) - 8);
					const lines = d.text.split('\n').reduce((n, l) => n + (d.style.wrap ? Math.max(1, Math.ceil((textWidth(l, d.style) - 8) / w)) : 1), 0);
					max = Math.max(max, lines * lineH + 6);
				}
				book.resize(sheet.id, 'row', [row], max > DEFAULT_ROW_H ? Math.ceil(max) : undefined);
			}
		});
	}

	function autofit(axis: 'col', c: number) {
		measureCtx ??= document.createElement('canvas').getContext('2d');
		if (!measureCtx) return;
		let max = 0;
		for (const [k, cell] of sheet.cells) {
			if (keyCol(k) !== c || !cell) continue;
			const r = Math.floor(k / 16384);
			const d = book.display(sheet, r, c);
			if (!d.text) continue;
			const s = d.style;
			measureCtx.font = `${s.italic ? 'italic ' : ''}${s.bold ? '700 ' : ''}${s.size ? `${s.size}pt` : '10pt'} ${s.font ? `'${s.font}',` : ''}Arial, sans-serif`;
			max = Math.max(max, ...d.text.split('\n').map((l) => measureCtx!.measureText(l).width));
		}
		const sel = view.isWholeCols() && view.indices('col').includes(c) ? view.indices('col') : [c];
		book.resize(sheet.id, axis, sel, max ? Math.ceil(max + 12) : undefined);
	}

	function ctx(e: MouseEvent) {
		e.preventDefault();
		const h = hit(e.clientX, e.clientY);
		if (h.area === 'none' || h.area === 'corner') return;
		if (view.edit) view.commit();
		if (h.area === 'cell' && !view.ranges.some((g) => h.r >= g.r1 && h.r <= g.r2 && h.c >= g.c1 && h.c <= g.c2)) view.select({ r: h.r, c: h.c });
		if (h.area === 'col' && !fullSel('col', h.c)) view.selectCols(h.c, h.c);
		if (h.area === 'row' && !fullSel('row', h.r)) view.selectRows(h.r, h.r);
		// The right click may have focused the scroll container: give focus back to the sink first, so the menu returns it
		// there when it closes (a focused scroller turns arrow keys into native scrolling).
		sink?.focus({ preventScroll: true });
		oncontext(e, h.area === 'cell' ? 'cell' : h.area);
	}

	// ---------- Keyboard ----------

	/** Keyboard while a floating object is selected: Delete, Escape, arrows (Shift = 10 px), Enter = edit chart. */
	function objectKey(e: KeyboardEvent): boolean {
		const id = view.object;
		if (!id) return false;
		const o = book.object(sheet.id, id);
		if (!o) {
			view.object = null;
			return false;
		}
		const mod = e.ctrlKey || e.metaKey;
		if (mod && ['c', 'x', 'v', 'z', 'y'].includes(e.key.toLowerCase())) return false; // clipboard events / undo
		e.preventDefault();
		if (e.key === 'Escape') view.object = null;
		else if (readonly) return true;
		else if (e.key === 'Delete' || e.key === 'Backspace') {
			book.removeObject(sheet.id, id);
			view.object = null;
		} else if (e.key.startsWith('Arrow')) {
			const step = e.shiftKey ? 10 : 1;
			moveObject(id, e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0, e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0);
		} else if (e.key === 'Enter' && o.kind === 'chart') view.editingChart = id;
		return true;
	}

	function key(e: KeyboardEvent) {
		wakeSink();
		if (e.isComposing) return;
		const mod = e.ctrlKey || e.metaKey;
		const editing = view.edit;
		// Ctrl+Shift+V = paste values only (Sheets); the paste event that follows can't tell Shift apart.
		pasteValuesNext = !editing && mod && e.shiftKey && e.key.toLowerCase() === 'v';
		// Ctrl+Alt+O: keyboard access to floating objects (cycles through them and scrolls to the one selected).
		if (!editing && mod && e.altKey && e.key.toLowerCase() === 'o') {
			e.preventDefault();
			const list = sheet.objects;
			if (!list.length) return;
			const i = list.findIndex((o) => o.id === view.object);
			const next = list[(i + 1) % list.length];
			view.object = next.id;
			view.active = { r: next.anchor.r, c: next.anchor.c };
			view.reveal++;
			return;
		}
		if (!editing && objectKey(e)) return;
		if (editing) {
			if (editing.from === 'cell' && assist?.key(e)) return;
			if (e.key === 'F4') {
				// Excel / Sheets: cycle the reference at the caret A1 → $A$1 → A$1 → $A1.
				e.preventDefault();
				const r = sink && editing.text.startsWith('=') ? toggleAbsolute(sink.value, sink.selectionStart ?? sink.value.length, sink.selectionEnd ?? sink.value.length) : null;
				if (r && sink) {
					editing.text = r.text;
					sink.value = r.text;
					sink.setSelectionRange(r.from, r.to);
					trackCaret();
				}
				return;
			}
			if (e.key === 'Enter' && e.altKey) {
				e.preventDefault();
				const pos = sink!.selectionStart ?? sink!.value.length;
				insertRef(pos, (sink!.selectionEnd ?? pos) - pos, '\n');
				return;
			}
			if (mod && e.code === 'Semicolon') {
				// Ctrl+; / Ctrl+Shift+; while typing: today's date / the time at the caret (Sheets).
				e.preventDefault();
				const pos = sink!.selectionStart ?? sink!.value.length;
				insertRef(pos, (sink!.selectionEnd ?? pos) - pos, nowText(e.shiftKey ? (e.altKey ? 'datetime' : 'time') : 'date'));
				return;
			}
			if (e.key === 'Enter') {
				e.preventDefault();
				if (mod) view.commitAll();
				else {
					view.commit();
					view.enter(e.shiftKey);
				}
				return;
			}
			if (e.key === 'Tab') {
				e.preventDefault();
				view.commit();
				view.tab(e.shiftKey);
				return;
			}
			if (e.key === 'Escape') {
				e.preventDefault();
				view.cancel();
				return;
			}
			if (e.key === 'F2') {
				e.preventDefault();
				editing.mode = editing.mode === 'edit' ? 'enter' : 'edit';
				return;
			}
			if (editing.mode === 'enter' && ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key) && !view.canPickRef(sink!.value)) {
				e.preventDefault();
				view.commit();
				arrow(e.key, e.shiftKey, mod);
			}
			return;
		}
		if (onshortcut(e)) return;
		// Ctrl + / Ctrl - / Ctrl+0: grid zoom instead of the browser's page zoom.
		if (mod && !e.altKey && (e.key === '+' || e.key === '=' || e.key === '-' || e.key === '0')) {
			e.preventDefault();
			const z = view.zoom;
			const up = ZOOM_STEPS.find((x) => x > z + 0.001) ?? 2;
			const down = [...ZOOM_STEPS].reverse().find((x) => x < z - 0.001) ?? 0.5;
			view.setZoom(e.key === '0' ? 1 : e.key === '-' ? down : up);
			return;
		}
		if (e.altKey && e.key === 'ArrowDown') {
			// Alt+↓ opens the dropdown of the cell (like Excel).
			const rule = validationAt(sheet.validations, view.active.r, view.active.c)?.rule;
			if (rule?.kind === 'list' || rule?.kind === 'listRange') {
				e.preventDefault();
				openDropdown(view.active.r, view.active.c);
				return;
			}
		}
		switch (e.key) {
			case 'ArrowUp':
			case 'ArrowDown':
			case 'ArrowLeft':
			case 'ArrowRight':
				e.preventDefault();
				arrow(e.key, e.shiftKey, mod);
				return;
			case 'Enter':
				e.preventDefault();
				view.enter(e.shiftKey);
				return;
			case 'Tab':
				e.preventDefault();
				view.tab(e.shiftKey);
				return;
			case 'F2':
				e.preventDefault();
				if (!readonly) view.startEdit(null, 'edit');
				return;
			case ' ': {
				// Shift+Space selects the rows, Ctrl+Space the columns (Sheets).
				if (e.shiftKey && !mod) {
					e.preventDefault();
					view.selectRows(view.primary.r1, view.primary.r2);
					return;
				}
				if (mod && !e.shiftKey) {
					e.preventDefault();
					view.selectCols(view.primary.c1, view.primary.c2);
					return;
				}
				// Space toggles checkboxes in the selection (like Sheets); otherwise it starts typing.
				const rule = validationAt(sheet.validations, view.active.r, view.active.c)?.rule;
				if (rule?.kind !== 'checkbox' || mod) break;
				e.preventDefault();
				if (!readonly) toggleChecks();
				return;
			}
			case 'Delete':
			case 'Backspace':
				e.preventDefault();
				if (!readonly) book.clear(sheet.id, view.ranges, 'contents');
				return;
			case 'Home':
				e.preventDefault();
				view.select(mod ? { r: 0, c: 0 } : { r: view.active.r, c: 0 }, { extend: e.shiftKey });
				return;
			case 'End':
				if (mod) {
					e.preventDefault();
					let maxR = 0;
					let maxC = 0;
					for (const k of sheet.cells.keys()) {
						maxR = Math.max(maxR, Math.floor(k / 16384));
						maxC = Math.max(maxC, k % 16384);
					}
					view.select({ r: maxR, c: maxC }, { extend: e.shiftKey });
				}
				return;
			case 'PageDown':
			case 'PageUp': {
				e.preventDefault();
				const n = Math.max(1, Math.floor((vh - HH - fh) / DEFAULT_ROW_H) - 1);
				view.move(e.key === 'PageDown' ? n : -n, 0, { extend: e.shiftKey });
				return;
			}
			case 'Escape':
				view.clip = null;
				return;
		}
		if (mod && e.key.toLowerCase() === 'a') {
			e.preventDefault();
			view.selectAll();
		}
	}

	function arrow(k: string, shift: boolean, mod: boolean) {
		const dr = k === 'ArrowUp' ? -1 : k === 'ArrowDown' ? 1 : 0;
		const dc = k === 'ArrowLeft' ? -1 : k === 'ArrowRight' ? 1 : 0;
		view.move(dr, dc, { extend: shift, jump: mod });
	}

	function input() {
		if (!sink) return;
		if (readonly) {
			sink.value = '';
			return;
		}
		if (!view.edit) view.startEdit(sink.value, 'enter');
		else view.edit.text = sink.value;
	}

	function compositionStart() {
		composing = true;
		if (!view.edit && !readonly) view.startEdit('', 'enter');
	}

	const OBJ_MARK = 'mai-object:';

	function onCopy(e: ClipboardEvent, cut: boolean) {
		if (view.edit) return;
		e.preventDefault();
		const o = view.object ? book.object(sheet.id, view.object) : undefined;
		if (o) {
			view.objClip = structuredClone($state.snapshot(o)) as SheetObject;
			e.clipboardData?.setData('text/plain', OBJ_MARK + o.id);
			if (cut && !readonly) {
				book.removeObject(sheet.id, o.id);
				view.object = null;
			}
			return;
		}
		const { text, html } = view.copy(cut && !readonly);
		e.clipboardData?.setData('text/plain', text);
		e.clipboardData?.setData('text/html', html);
	}

	function onPaste(e: ClipboardEvent) {
		if (view.edit || readonly) return;
		e.preventDefault();
		const text = e.clipboardData?.getData('text/plain');
		if (text?.startsWith(OBJ_MARK) && view.objClip) {
			const c = cloneObject(view.objClip, view.active);
			book.addObject(sheet.id, c);
			view.object = c.id;
			return;
		}
		const files = [...(e.clipboardData?.files ?? [])].filter(isImageFile);
		if (files.length && !text) {
			void insertImages(view, files);
			return;
		}
		view.paste({ text, html: e.clipboardData?.getData('text/html') || undefined }, pasteValuesNext ? 'values' : 'all');
		pasteValuesNext = false;
	}
	let pasteValuesNext = false;

	const clipRect = $derived(view.clip && view.clip.sheetId === sheet.id ? rectOf(view.clip.range) : null);
	const atBottom = $derived(sy + vh >= HH + rows.total + EXTRA - 4);
</script>

{#snippet unhide(axis: 'row' | 'col', i: number)}
	<!-- Arrows on the boundary where user-hidden rows/columns are (like Sheets); click shows them again. -->
	{@const run = hiddenRunBefore(axis, i)}
	{#if run}
		{@const ax = axis === 'col' ? cols : rows}
		{@const at = run[0] < i ? ax.offset(i) : ax.offset(i) + ax.size(i)}
		<button
			data-unhide
			class="absolute z-10 grid place-items-center rounded-sm border border-line bg-surface text-[9px] leading-none text-muted shadow-sm hover:text-accent"
			style={axis === 'col' ? `left:${at - 8}px;top:${HH / 2 - 7}px;width:16px;height:14px` : `top:${at - 7}px;left:${HW / 2 - 8}px;width:16px;height:14px`}
			title={t().sheet.unhide(run.length)}
			aria-label={t().sheet.unhide(run.length)}
			disabled={readonly}
			onclick={() => book.setHidden(sheet.id, axis, run, false)}>{axis === 'col' ? '◂▸' : '▴▾'}</button
		>
	{/if}
{/snippet}

{#snippet cellList(list: CellBox[])}
	{#each list as b (b.key)}
		<div
			class="cell absolute box-border flex border-b border-grid px-1 leading-tight whitespace-pre {b.ow ? 'z-[1] overflow-visible' : 'overflow-hidden'} {b.nr ? '' : 'border-r'}"
			style="left:{b.x}px;top:{b.y}px;width:{b.w}px;height:{b.h}px;{styleCss(b.d.style, b.d.align, b.d.color)}"
			role="gridcell"
			title={b.d.text === '#ERROR!' ? t().sheet.parseError : b.val?.invalid ? t().validation.invalidCell(b.val.invalid) : undefined}
			aria-rowindex={b.r + 1}
			aria-colindex={b.c + 1}
		>
			{#if b.img}
				{@const u = urls.get(b.img.blobId)}
				{#if u}<img src={u} alt={b.img.alt ?? ''} draggable="false" class="pointer-events-none absolute inset-px h-[calc(100%-2px)] w-[calc(100%-2px)] select-none" style="object-fit:{b.img.fit}" />{/if}
			{/if}
			{#if b.val?.kind === 'checkbox'}
				<!-- Checkbox validation: the value (TRUE/FALSE or custom) is shown as a box, like Sheets. -->
				<input
					data-cell-check
					type="checkbox"
					class="m-auto size-3.5 cursor-pointer accent-[var(--c-accent)]"
					checked={b.val.checked}
					disabled={readonly}
					tabindex="-1"
					aria-label={`${colName(b.c)}${b.r + 1}`}
					onmousedown={(e) => e.preventDefault()}
					onclick={() => {
						// No preventDefault here: the browser would restore the old mark after Svelte drew the new one.
						// The grid keeps the keyboard focus (mousedown above), so arrows and Space keep working.
						view.select({ r: b.r, c: b.c });
						toggleChecks();
						view.focusTick++;
					}}
				/>
			{:else if b.val?.kind === 'list' && b.val.chip}
				<span class="my-auto min-w-0 truncate rounded-full px-2 py-px text-[0.85em] text-[#202124]" style="background:{b.val.chip}">{b.d.text}</span>
			{:else}
				<span class="min-w-0 {b.d.style.wrap ? '' : b.ow ? 'shrink-0 overflow-hidden' : 'overflow-hidden text-ellipsis'}" class:pr-4={b.filterBtn || b.val?.kind === 'list'} style={b.ow ? `width:${b.ow - 8}px` : ''}>{b.d.text}</span>
			{/if}
			{#if b.val?.kind === 'list' && !readonly}
				<button data-dropdown class="absolute top-1/2 right-0.5 grid size-4 -translate-y-1/2 place-items-center text-[9px] text-muted hover:text-fg" tabindex="-1" aria-label={t().validation.kinds.list} onclick={() => openDropdown(b.r, b.c)}>▼</button>
			{/if}
			{#if b.val?.invalid}
				<span class="pointer-events-none absolute top-0 right-0 size-0 border-t-[7px] border-l-[7px] border-t-bad border-l-transparent" aria-hidden="true"></span>
			{/if}
			{#if b.filterBtn}
				{@const crit = sheet.filter?.criteria[b.c]}
				<button
					data-filter-btn
					class="absolute top-1/2 right-0.5 grid size-4 -translate-y-1/2 place-items-center rounded-sm border border-line bg-surface text-[9px] {crit?.values || crit?.cond ? 'text-accent' : 'text-muted'}"
					aria-label={t().sheet.filter}
					onclick={(e) => {
						const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
						onfilter(b.c, r.left, r.bottom);
					}}>▼</button
				>
			{/if}
		</div>
	{/each}
{/snippet}

{#snippet overlays(p: { id: string })}
	{#each selRects as g, i (i)}
		<div class="pointer-events-none absolute bg-sel-fill" style="left:{g.x}px;top:{g.y}px;width:{g.w}px;height:{g.h}px" class:hidden={!multi && i === selRects.length - 1}></div>
	{/each}
	{#if primaryRect && multi}
		<div class="pointer-events-none absolute border border-sel" style="left:{primaryRect.x}px;top:{primaryRect.y}px;width:{primaryRect.w}px;height:{primaryRect.h}px"></div>
	{/if}
	{#each refRects as g, i (i)}
		<div class="pointer-events-none absolute border-2 border-dashed" style="left:{g.x}px;top:{g.y}px;width:{g.w}px;height:{g.h}px;border-color:{g.color};background:{g.color}14"></div>
	{/each}
	{#if clipRect}
		<div class="clip-ants pointer-events-none absolute" style="left:{clipRect.x}px;top:{clipRect.y}px;width:{clipRect.w}px;height:{clipRect.h}px"></div>
	{/if}
	{#if fillRect}
		<div class="pointer-events-none absolute border border-dashed border-sel" style="left:{fillRect.x}px;top:{fillRect.y}px;width:{fillRect.w}px;height:{fillRect.h}px"></div>
	{/if}
	{#if !view.edit}
		<div class="pointer-events-none absolute border-2 border-sel" style="left:{activeRect.x - 1}px;top:{activeRect.y - 1}px;width:{activeRect.w + 1}px;height:{activeRect.h + 1}px"></div>
	{/if}
	{#if primaryRect && !readonly && !view.edit && p.id !== 'none'}
		<div
			class="absolute z-10 size-[7px] cursor-crosshair border border-surface bg-sel"
			style="left:{primaryRect.x + primaryRect.w - 4}px;top:{primaryRect.y + primaryRect.h - 4}px"
			onpointerdown={fillDown}
			role="presentation"
		></div>
	{/if}
{/snippet}

<!-- isolate: the grid's own z-indexes (objects, handles, fill handle) never stack over the header or toolbar. -->
<div class="relative isolate min-h-0 flex-1">
	<div bind:this={scroller} class="grid-scroller absolute inset-0 overflow-auto" style:zoom={view.zoom === 1 ? undefined : view.zoom} onscroll={onScroll}>
		<div class="relative" style="width:{HW + cols.total}px;height:{HH + rows.total + EXTRA}px">
			<div
				data-viewport
				class="sticky top-0 left-0 overflow-hidden bg-surface text-[10pt] text-fg select-none [contain:paint]"
				style="width:{vw}px;height:{vh}px;touch-action:{drag && drag.kind !== 'touch' ? 'none' : 'auto'}"
				onpointerdown={down}
				onpointermove={move}
				onpointerup={up}
				onpointercancel={up}
				ondblclick={dbl}
				ondragover={(e) => e.dataTransfer?.types.includes('Files') && e.preventDefault()}
				ondrop={onDrop}
				oncontextmenu={ctx}
				role="grid"
				tabindex="-1"
				aria-label={sheet.name}
				aria-rowcount={sheet.rows}
				aria-colcount={sheet.cols}
			>
				{#each panes as p (p.id)}
					<!-- contain: paint = hard clip: object handles scrolled out of the pane must never show over the header. -->
						<div class="absolute overflow-hidden [contain:paint]" style="left:{p.left}px;top:{p.top}px;width:{p.w}px;height:{p.h}px">
						<div class="absolute top-0 left-0" style="transform:translate({p.tx}px,{p.ty}px)">
							{#if p.id === 'body'}{@render cellList(bodyBoxes)}{:else if p.id === 'top'}{@render cellList(topBoxes)}{:else if p.id === 'left'}{@render cellList(leftBoxes)}{:else}{@render cellList(cornerBoxes)}{/if}
							{@render overlays(p)}
							<ObjectLayer {view} objects={paneObjects[p.id]} {rows} {cols} {readonly} {urls} {dataFor} visible={{ x1: -p.tx, y1: -p.ty, x2: -p.tx + p.w, y2: -p.ty + p.h }} />
						</div>
					</div>
				{/each}

				<!-- Column headers -->
				{#each [{ id: 'fc', cs: frozenCols, left: HW, w: fw, tx: 0 }, { id: 'bc', cs: bodyCols, left: HW + fw, w: Math.max(0, vw - HW - fw), tx: -(fw + sx) }] as hp (hp.id)}
					<div class="absolute top-0 overflow-hidden" style="left:{hp.left}px;width:{hp.w}px;height:{HH}px">
						<div class="absolute top-0 left-0" style="transform:translateX({hp.tx}px)">
							{#each hp.cs as c (c)}
								<div
									class="absolute top-0 box-border flex items-center justify-center border-r border-b border-grid text-xs {fullSel('col', c) ? 'bg-sel text-white' : inSel('col', c) ? 'bg-grid-head-active font-semibold text-fg' : 'bg-grid-head text-muted'}"
									style="left:{cols.offset(c)}px;width:{cols.size(c)}px;height:{HH}px"
									role="columnheader"
								>
									{colName(c)}
								</div>
								{@render unhide('col', c)}
							{/each}
						</div>
					</div>
				{/each}
				<!-- Row headers -->
				{#each [{ id: 'fr', rs: frozenRows, top: HH, h: fh, ty: 0 }, { id: 'br', rs: bodyRows, top: HH + fh, h: Math.max(0, vh - HH - fh), ty: -(fh + sy) }] as hp (hp.id)}
					<div class="absolute left-0 overflow-hidden" style="top:{hp.top}px;width:{HW}px;height:{hp.h}px">
						<div class="absolute top-0 left-0" style="transform:translateY({hp.ty}px)">
							{#each hp.rs as r (r)}
								<div
									class="absolute left-0 box-border flex items-center justify-center border-r border-b border-grid text-xs {fullSel('row', r) ? 'bg-sel text-white' : inSel('row', r) ? 'bg-grid-head-active font-semibold text-fg' : 'bg-grid-head text-muted'}"
									style="top:{rows.offset(r)}px;height:{rows.size(r)}px;width:{HW}px"
									role="rowheader"
								>
									{r + 1}
								</div>
								{@render unhide('row', r)}
							{/each}
							{#if hp.id === 'br'}
								<div class="absolute left-0 flex items-center" style="top:{rows.total}px;height:{EXTRA}px">
									{#if !readonly && atBottom}
										<button data-add-rows class="btn ml-2 !py-0.5 text-xs whitespace-nowrap" onclick={() => book.addRows(sheet.id, 1000)}>{t().sheet.addRows(1000)}</button>
									{/if}
								</div>
							{/if}
						</div>
					</div>
				{/each}
				<!-- Corner -->
				<button class="absolute top-0 left-0 border-r border-b border-grid bg-grid-head" style="width:{HW}px;height:{HH}px" aria-label={t().sheet.selectAll} onclick={() => view.selectAll()}></button>
				<!-- Frozen separators -->
				{#if fr > 0}<div class="pointer-events-none absolute left-0 h-[2px] bg-faint/60" style="top:{HH + fh - 1}px;width:{vw}px"></div>{/if}
				{#if fc > 0}<div class="pointer-events-none absolute top-0 w-[2px] bg-faint/60" style="left:{HW + fw - 1}px;height:{vh}px"></div>{/if}
				{#if live}
					<div class="pointer-events-none absolute bg-sel" style={live.axis === 'col' ? `left:${screenX(live.index, cols.offset(live.index + 1)) - 1}px;top:0;width:2px;height:${vh}px` : `top:${screenY(live.index, rows.offset(live.index + 1)) - 1}px;left:0;height:2px;width:${vw}px`}></div>
				{/if}

				<!-- Editor / input sink. A formula is drawn colored by FormulaText underneath (same box, transparent text). -->
				{#if colorEdit}
					<FormulaText
						text={view.edit?.text ?? ''}
						class="pointer-events-none absolute z-20 overflow-hidden border-2 border-transparent bg-surface px-1 text-[10pt] leading-tight whitespace-pre text-fg"
						style="left:{editRect.x - 1}px;top:{editRect.y - 1}px;min-width:{editRect.w + 1}px;min-height:{editRect.h + 1}px;{editSize.replace('field-sizing:content;', '')}max-width:{Math.max(editRect.w + 1, vw - editRect.x - 4)}px;{editStyle}"
					/>
				{/if}
				<textarea
					bind:this={sink}
					class="absolute z-20 resize-none overflow-hidden border-2 border-sel px-1 text-[10pt] leading-tight whitespace-pre outline-none {colorEdit ? 'bg-transparent text-transparent caret-fg' : 'bg-surface text-fg'} {view.edit && view.edit.from === 'cell' ? '' : 'pointer-events-none opacity-0'}"
					style="left:{sinkAt.x - 1}px;top:{sinkAt.y - 1}px;min-width:{editRect.w + 1}px;min-height:{editRect.h + 1}px;{view.edit ? `${editSize}max-width:${Math.max(editRect.w + 1, vw - editRect.x - 4)}px;` : 'width:2px;height:2px;'}{colorEdit ? editStyle.replace(/background:[^;]*;?/, '').replace(/(^|;)color:[^;]*/, '$1') : editStyle}"
					spellcheck="false"
					autocomplete="off"
					autocapitalize="off"
					aria-label={t().sheet.formulaBar}
					onkeydown={key}
					oninput={() => (input(), trackCaret())}
					onkeyup={trackCaret}
					onclick={trackCaret}
					oncompositionstart={compositionStart}
					oncompositionend={() => {
						composing = false;
						input();
					}}
					oncopy={(e) => onCopy(e, false)}
					oncut={(e) => onCopy(e, true)}
					onpaste={onPaste}
				></textarea>
				{#if colorEdit && view.edit}
					<FormulaAssist bind:this={assist} text={view.edit.text} {caret} sheets={sheetNames} {fnNames} style="left:{editRect.x}px;top:{editRect.y + editRect.h + 2}px" onapply={applyAssist} />
				{/if}
			</div>
		</div>
	</div>
</div>

<style>
	/* Each cell has a fixed box: isolate its layout/paint so adding/removing cells stays cheap. */
	:global(.cell) {
		contain: layout paint style;
	}
	:global(.cell.overflow-visible) {
		contain: layout style;
	}
	.grid-scroller {
		scrollbar-width: thin;
	}
	.clip-ants {
		background:
			linear-gradient(90deg, var(--c-sel) 50%, transparent 50%) repeat-x top / 8px 2px,
			linear-gradient(90deg, var(--c-sel) 50%, transparent 50%) repeat-x bottom / 8px 2px,
			linear-gradient(0deg, var(--c-sel) 50%, transparent 50%) repeat-y left / 2px 8px,
			linear-gradient(0deg, var(--c-sel) 50%, transparent 50%) repeat-y right / 2px 8px;
		animation: ants 0.6s linear infinite;
	}
	@keyframes ants {
		to {
			background-position:
				8px top,
				-8px bottom,
				left -8px,
				right 8px;
		}
	}
</style>

<ContextMenu at={dropdown?.at ?? null} onclose={() => ((dropdown = null), (view.focusTick++))} label={t().validation.kinds.list}>
	{#snippet children()}
		{#each dropdown?.items ?? [] as item, i (i)}
			{@const color = CHIP_COLORS[i % CHIP_COLORS.length]}
			<button class="menu-item" aria-pressed={item === dropdown?.current} onclick={() => pickItem(item)}>
				<span class="size-2.5 shrink-0 rounded-full" style="background:{color}"></span>{item}
			</button>
		{/each}
		{#if !dropdown?.items.length}<p class="px-3 py-1 text-xs text-faint">—</p>{/if}
	{/snippet}
</ContextMenu>
