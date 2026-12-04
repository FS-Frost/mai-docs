<script lang="ts">
	// Editable slide. Pointer math happens in logical slide coordinates (px at 96 dpi); the view is scaled to fit.
	// Drags commit with a coalescing key, so one gesture = one undo step.
	import { onMount } from 'svelte';
	import type { Deck } from '../../slides/deck.svelte.ts';
	import { snapRect, intersects, union, type Guide, type Rect } from '../../slides/geometry.ts';
	import { uid, type ChartEl, type El, type MediaEl, type ShapeEl } from '../../slides/model.ts';
	import { cellAt, cellBox, expand, scaleTable, setCells } from '../../slides/table.ts';
	import { fitSize, prepareImage } from '../../files/images.ts';
	import { isMedia, mediaKind, mediaMime, MAX_MEDIA_BYTES, videoPoster } from '../../files/media.ts';
	import { putBlob } from '../../storage/blobs.ts';
	import { textDoc } from '../../slides/model.ts';
	import { toast } from '../../client/toast.svelte.ts';
	import { t } from '../../i18n/index.svelte.ts';
	import SlideView from './SlideView.svelte';
	import TextEditorBox from './TextEditorBox.svelte';
	import CanvasMenu from './CanvasMenu.svelte';
	import type { MenuAt } from '../ContextMenu.svelte';
	import { applyStyle, GRID_STEP, rulerTicks, snapGrid, type RulerUnit } from '../../slides/tools.ts';
	import { cropDrag, fullRect, type CropDir } from '../../slides/crop.ts';
	import { mediaUrl } from '../../slides/render.svelte.ts';
	import { isLineGeom, type ImageEl } from '../../slides/model.ts';
	import { cloneEls, expandGroups, rotateEls, scaleEls, selectedGroup } from '../../slides/groups.ts';
	import { elementAt, isConnector, lineEnds, lineFromEnds, nearestSite, sites } from '../../slides/connectors.ts';
	import { animKind, pathEnd } from '../../slides/motion.ts';

	let {
		deck,
		fileId,
		readonly = false,
		oneditchart,
		onmotion,
		ontheme,
		onreplaceicon,
		showRuler = false,
		showGrid = false,
		gridSnap = false,
		showGuides = true,
		rulerUnit = 'cm'
	}: {
		deck: Deck;
		fileId: string;
		readonly?: boolean;
		showRuler?: boolean;
		showGrid?: boolean;
		gridSnap?: boolean;
		showGuides?: boolean;
		rulerUnit?: RulerUnit;
		oneditchart?: (el: ChartEl) => void;
		onmotion?: () => void;
		ontheme?: () => void;
		onreplaceicon?: (id: string) => void;
	} = $props();

	let host = $state<HTMLDivElement>();
	let box = $state({ w: 800, h: 450 });
	const size = $derived(deck.content.size);
	const scale = $derived(Math.max(0.05, Math.min((box.w - 48) / size.w, (box.h - 48) / size.h)));
	const slide = $derived(deck.slide);
	const theme = $derived(deck.content.theme);

	onMount(() => {
		const ro = new ResizeObserver(() => {
			if (host) box = { w: host.clientWidth, h: host.clientHeight };
		});
		if (host) ro.observe(host);
		return () => ro.disconnect();
	});

	let surface = $state<HTMLDivElement>();
	const toLogical = (e: { clientX: number; clientY: number }) => {
		const r = surface!.getBoundingClientRect();
		return { x: (e.clientX - r.left) / scale, y: (e.clientY - r.top) / scale };
	};

	// ---------- Drag state ----------

	type Dir = 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw';
	type Drag =
		// start = client px + scale at pointerdown: selecting can change the toolbar height and shift the slide under a still pointer.
		| { kind: 'move'; start: { x: number; y: number; s: number }; orig: Map<string, Rect>; key: string; moved: boolean; pointer: number; drill?: string }
		| { kind: 'gresize'; dir: Dir; start: { x: number; y: number }; orig: El[]; box: Rect; key: string; pointer: number }
		| { kind: 'grotate'; center: { x: number; y: number }; a0: number; orig: El[]; key: string; pointer: number }
		| { kind: 'end'; end: 'a' | 'b'; orig: ShapeEl; key: string; pointer: number }
		| { kind: 'resize'; dir: Dir; start: { x: number; y: number }; orig: El; key: string; pointer: number }
		| { kind: 'rotate'; center: { x: number; y: number }; orig: number; key: string; pointer: number }
		| { kind: 'marquee'; start: { x: number; y: number }; base: string[]; pointer: number }
		| { kind: 'cells'; table: string; r: number; c: number; pointer: number }
		| { kind: 'guide'; axis: 'x' | 'y'; index: number; from: number; pointer: number }
		| { kind: 'crop'; dir: CropDir; start: { x: number; y: number }; orig: ImageEl; key: string; pointer: number };
	let drag: Drag | null = null;
	let guides = $state<Guide[]>([]);
	let marquee = $state<Rect | null>(null);
	/** Element whose connection sites are shown while a connector end is dragged (active = site it snaps to). */
	let siteHint = $state<{ el: El; active: number | null } | null>(null);
	/** Guide being dragged (new from a ruler: index -1). */
	let guideDrag = $state<{ axis: 'x' | 'y'; index: number; at: number } | null>(null);
	const guideList = $derived(deck.content.guides ?? { x: [], y: [] });
	/** Guides as zero-size snap targets. */
	const guideRects = $derived<Rect[]>(showGuides ? [...guideList.x.map((x) => ({ x, y: 0, w: 0, h: size.h })), ...guideList.y.map((y) => ({ x: 0, y, w: size.w, h: 0 }))] : []);
	/** Slide position inside the canvas (it is centered), for the rulers. */
	const ox = $derived((box.w - size.w * scale) / 2);
	const oy = $derived((box.h - size.h * scale) / 2);
	const ticksX = $derived(showRuler ? rulerTicks(size.w, rulerUnit, scale) : []);
	const ticksY = $derived(showRuler ? rulerTicks(size.h, rulerUnit, scale) : []);

	function downGuide(e: PointerEvent, axis: 'x' | 'y', index: number) {
		if (e.button !== 0 || readonly) return;
		e.stopPropagation();
		const from = index >= 0 ? guideList[axis][index] : NaN;
		drag = { kind: 'guide', axis, index, from, pointer: e.pointerId };
		(e.currentTarget as Element).setPointerCapture(e.pointerId);
		const p = toLogical(e);
		guideDrag = { axis, index, at: index >= 0 ? from : Math.round(axis === 'x' ? p.x : p.y) };
	}

	function endGuide(d: Extract<Drag, { kind: 'guide' }>) {
		const g = guideDrag;
		guideDrag = null;
		if (!g || g.at === d.from) return;
		const max = d.axis === 'x' ? size.w : size.h;
		const list = guideList[d.axis].filter((_, i) => i !== d.index);
		if (g.at >= 0 && g.at <= max) list.push(g.at);
		deck.setGuides({ ...guideList, [d.axis]: list });
	}

	function capture(e: PointerEvent) {
		surface?.setPointerCapture(e.pointerId);
	}

	function downElement(e: PointerEvent, el: El) {
		if (e.button !== 0) return;
		e.stopPropagation();
		host?.focus({ preventScroll: true });
		if (deck.painter && !readonly) {
			const st = deck.painter.style;
			deck.updateElements([el.id], (x) => applyStyle(x, st));
			deck.selection = [el.id];
			if (!deck.painter.sticky) deck.painter = null;
			return;
		}
		if (deck.cropping && deck.cropping !== el.id) deck.cropping = null;
		if (deck.editing === el.id) return;
		if (deck.editing) deck.stopEditing();
		// A selected table takes clicks as cell selection (drag = range, Shift = extend).
		if (el.kind === 'table' && deck.selection.length === 1 && deck.selection[0] === el.id) {
			const p = toLogical(e);
			const hit = cellAt(el, p.x - el.x, p.y - el.y);
			if (hit) {
				if (e.shiftKey && deck.cellSel) deck.cellSel = expand(el, { ...deck.cellSel, r2: hit.r, c2: hit.c });
				else deck.cellSel = { r1: hit.r, c1: hit.c, r2: hit.r, c2: hit.c };
				drag = { kind: 'cells', table: el.id, r: deck.cellSel.r1, c: deck.cellSel.c1, pointer: e.pointerId };
				capture(e);
				return;
			}
		}
		deck.cellSel = null;
		// Groups are picked as a whole; a click on a member of the selected group (without dragging) picks that member.
		const ids = expandGroups(slide.elements, [el.id]);
		if (e.shiftKey || e.ctrlKey || e.metaKey) {
			const all = ids.every((i) => deck.selection.includes(i));
			deck.selection = all ? deck.selection.filter((s) => !ids.includes(s)) : [...new Set([...deck.selection, ...ids])];
			return;
		}
		let drill: string | undefined;
		if (!deck.selection.includes(el.id)) deck.selection = ids;
		else if (el.group && selectedGroup(slide.elements, deck.selection) === el.group) drill = el.id;
		if (readonly) return;
		const orig = new Map(deck.selected.map((s) => [s.id, { x: s.x, y: s.y, w: s.w, h: s.h }]));
		drag = { kind: 'move', start: { x: e.clientX, y: e.clientY, s: scale }, orig, key: `move:${uid()}`, moved: false, pointer: e.pointerId, drill };
		capture(e);
	}

	function downSurface(e: PointerEvent) {
		if (e.button !== 0) return;
		host?.focus({ preventScroll: true });
		if (deck.editing) deck.stopEditing();
		deck.cropping = null;
		deck.cellSel = null;
		const base = e.shiftKey ? [...deck.selection] : [];
		deck.selection = base;
		drag = { kind: 'marquee', start: toLogical(e), base, pointer: e.pointerId };
		capture(e);
	}

	function downHandle(e: PointerEvent, dir: Dir) {
		e.stopPropagation();
		const el = deck.selected[0];
		if (!el || readonly) return;
		drag = { kind: 'resize', dir, start: toLogical(e), orig: structuredClone($state.snapshot(el)) as El, key: `resize:${uid()}`, pointer: e.pointerId };
		capture(e);
	}

	function downCrop(e: PointerEvent, dir: CropDir) {
		e.stopPropagation();
		const el = deck.selected[0];
		if (el?.kind !== 'image' || readonly) return;
		drag = { kind: 'crop', dir, start: toLogical(e), orig: structuredClone($state.snapshot(el)) as ImageEl, key: `crop:${uid()}`, pointer: e.pointerId };
		capture(e);
	}

	function downGroupHandle(e: PointerEvent, dir: Dir) {
		e.stopPropagation();
		if (readonly || !selBox) return;
		drag = { kind: 'gresize', dir, start: toLogical(e), orig: structuredClone($state.snapshot(deck.selected)) as El[], box: { ...selBox }, key: `gresize:${uid()}`, pointer: e.pointerId };
		capture(e);
	}

	function downGroupRotate(e: PointerEvent) {
		e.stopPropagation();
		if (readonly || !selBox) return;
		const center = { x: selBox.x + selBox.w / 2, y: selBox.y + selBox.h / 2 };
		const p = toLogical(e);
		drag = { kind: 'grotate', center, a0: (Math.atan2(p.y - center.y, p.x - center.x) * 180) / Math.PI, orig: structuredClone($state.snapshot(deck.selected)) as El[], key: `grotate:${uid()}`, pointer: e.pointerId };
		capture(e);
	}

	function downEnd(e: PointerEvent, end: 'a' | 'b') {
		e.stopPropagation();
		const el = deck.selected[0];
		if (readonly || !el || !isConnector(el)) return;
		drag = { kind: 'end', end, orig: structuredClone($state.snapshot(el)) as ShapeEl, key: `end:${uid()}`, pointer: e.pointerId };
		capture(e);
	}

	function downRotate(e: PointerEvent) {
		e.stopPropagation();
		const el = deck.selected[0];
		if (!el || readonly) return;
		drag = { kind: 'rotate', center: { x: el.x + el.w / 2, y: el.y + el.h / 2 }, orig: el.rot, key: `rotate:${uid()}`, pointer: e.pointerId };
		capture(e);
	}

	function move(e: PointerEvent) {
		if (!drag || e.pointerId !== drag.pointer) return;
		const p = toLogical(e);
		if (drag.kind === 'move') {
			let dx = (e.clientX - drag.start.x) / drag.start.s;
			let dy = (e.clientY - drag.start.y) / drag.start.s;
			if (!drag.moved && Math.hypot(dx, dy) * scale < 3) return;
			drag.moved = true;
			const moved = union([...drag.orig.values()].map((r) => ({ ...r, x: r.x + dx, y: r.y + dy })));
			if (!e.altKey && gridSnap) {
				dx += snapGrid(moved.x) - moved.x;
				dy += snapGrid(moved.y) - moved.y;
				guides = [];
			} else if (!e.altKey) {
				const ids = new Set(drag.orig.keys());
				const targets: Rect[] = [{ x: 0, y: 0, w: size.w, h: size.h }, ...guideRects, ...slide.elements.filter((x) => !ids.has(x.id))];
				const s = snapRect(moved, targets, 6 / scale);
				dx += s.dx;
				dy += s.dy;
				guides = s.guides;
			} else guides = [];
			const orig = drag.orig;
			deck.updateElements([...orig.keys()], (el) => ({ ...el, x: Math.round(orig.get(el.id)!.x + dx), y: Math.round(orig.get(el.id)!.y + dy) }), drag.key);
		} else if (drag.kind === 'resize') {
			const o = drag.orig;
			const th = (o.rot * Math.PI) / 180;
			const cos = Math.cos(th);
			const sin = Math.sin(th);
			const gx = p.x - drag.start.x;
			const gy = p.y - drag.start.y;
			const ldx = gx * cos + gy * sin;
			const ldy = -gx * sin + gy * cos;
			const sx = drag.dir.includes('e') ? 1 : drag.dir.includes('w') ? -1 : 0;
			const sy = drag.dir.includes('s') ? 1 : drag.dir.includes('n') ? -1 : 0;
			let nw = Math.max(8, o.w + sx * ldx);
			let nh = Math.max(o.kind === 'shape' && isLineGeom(o.geom) ? 0 : 8, o.h + sy * ldy);
			const keepRatio = (sx && sy && (e.shiftKey || o.kind === 'image')) && !(o.kind === 'image' && e.shiftKey);
			if (keepRatio) {
				const r = o.w / Math.max(1, o.h);
				if (nw / r > nh) nh = nw / r;
				else nw = nh * r;
			}
			const lcx = (sx * (nw - o.w)) / 2;
			const lcy = (sy * (nh - o.h)) / 2;
			const cx = o.x + o.w / 2 + lcx * cos - lcy * sin;
			const cy = o.y + o.h / 2 + lcx * sin + lcy * cos;
			const box = { x: Math.round(cx - nw / 2), y: Math.round(cy - nh / 2), w: Math.round(nw), h: Math.round(nh) };
			if (o.kind === 'table') deck.updateElements([o.id], () => ({ ...scaleTable(o, box.w, box.h), x: box.x, y: box.y }), drag.key);
			else deck.patch([o.id], box, drag.key);
		} else if (drag.kind === 'rotate') {
			let a = (Math.atan2(p.y - drag.center.y, p.x - drag.center.x) * 180) / Math.PI + 90;
			if (e.shiftKey) a = Math.round(a / 15) * 15;
			else if (Math.abs(((a % 360) + 360) % 360) < 3 || Math.abs((((a % 360) + 360) % 360) - 360) < 3) a = 0;
			a = Math.round(((a % 360) + 360) % 360);
			deck.patch(deck.selection, { rot: a }, drag.key);
		} else if (drag.kind === 'gresize') {
			const b = drag.box;
			const dx = p.x - drag.start.x;
			const dy = p.y - drag.start.y;
			let x1 = b.x;
			let y1 = b.y;
			let x2 = b.x + b.w;
			let y2 = b.y + b.h;
			if (drag.dir.includes('w')) x1 = Math.min(x1 + dx, x2 - 8);
			if (drag.dir.includes('e')) x2 = Math.max(x2 + dx, x1 + 8);
			if (drag.dir.includes('n')) y1 = Math.min(y1 + dy, y2 - 8);
			if (drag.dir.includes('s')) y2 = Math.max(y2 + dy, y1 + 8);
			if (e.shiftKey && drag.dir.length === 2) {
				const r = b.w / Math.max(1, b.h);
				let nw = x2 - x1;
				let nh = y2 - y1;
				if (nw / r > nh) nh = nw / r;
				else nw = nh * r;
				if (drag.dir.includes('w')) x1 = x2 - nw;
				else x2 = x1 + nw;
				if (drag.dir.includes('n')) y1 = y2 - nh;
				else y2 = y1 + nh;
			}
			const m = new Map(scaleEls(drag.orig, b, { x: x1, y: y1, w: x2 - x1, h: y2 - y1 }).map((x) => [x.id, x]));
			deck.updateElements([...m.keys()], (x) => m.get(x.id) ?? x, drag.key);
		} else if (drag.kind === 'grotate') {
			let da = (Math.atan2(p.y - drag.center.y, p.x - drag.center.x) * 180) / Math.PI - drag.a0;
			if (e.shiftKey) da = Math.round(da / 15) * 15;
			const m = new Map(rotateEls(drag.orig, drag.center, da).map((x) => [x.id, x]));
			deck.updateElements([...m.keys()], (x) => m.get(x.id) ?? x, drag.key);
		} else if (drag.kind === 'end') {
			const o = drag.orig;
			const hit = e.altKey ? null : nearestSite(slide.elements, p, 10 / scale, o.id);
			const pt = hit ? hit.pt : gridSnap && !e.altKey ? { x: snapGrid(p.x), y: snapGrid(p.y) } : p;
			const ends = lineEnds(o);
			ends[drag.end] = pt;
			const conn = { ...(o.conn ?? {}) };
			if (hit) conn[drag.end] = { el: hit.el, site: hit.site };
			else delete conn[drag.end];
			deck.updateElements([o.id], (x) => ({ ...x, ...lineFromEnds(ends.a, ends.b), conn: conn.a || conn.b ? conn : undefined }) as El, drag.key);
			const under = hit ? slide.elements.find((x) => x.id === hit.el) : elementAt(slide.elements, p, o.id, 12 / scale);
			siteHint = under ? { el: under, active: hit ? hit.site : null } : null;
		} else if (drag.kind === 'crop') {
			const o = drag.orig;
			const th = (o.rot * Math.PI) / 180;
			const gx = p.x - drag.start.x;
			const gy = p.y - drag.start.y;
			const ldx = gx * Math.cos(th) + gy * Math.sin(th);
			const ldy = -gx * Math.sin(th) + gy * Math.cos(th);
			deck.patch([o.id], cropDrag(o, drag.dir, ldx, ldy) as Partial<ImageEl>, drag.key);
		} else if (drag.kind === 'guide') {
			const v = Math.round(drag.axis === 'x' ? p.x : p.y);
			guideDrag = { axis: drag.axis, index: drag.index, at: gridSnap ? snapGrid(v) : v };
		} else if (drag.kind === 'cells') {
			const id = drag.table;
			const tb = slide.elements.find((x) => x.id === id);
			if (tb?.kind !== 'table') return;
			const hit = cellAt(tb, p.x - tb.x, p.y - tb.y);
			if (hit) deck.cellSel = expand(tb, { r1: drag.r, c1: drag.c, r2: hit.r, c2: hit.c });
		} else {
			const r = { x: Math.min(p.x, drag.start.x), y: Math.min(p.y, drag.start.y), w: Math.abs(p.x - drag.start.x), h: Math.abs(p.y - drag.start.y) };
			marquee = r;
			const hit = slide.elements.filter((el) => !el.locked && intersects(r, el)).map((el) => el.id);
			deck.selection = [...new Set([...drag.base, ...expandGroups(slide.elements, hit)])];
		}
	}

	function up(e: PointerEvent) {
		if (!drag || e.pointerId !== drag.pointer) return;
		if (drag.kind === 'guide') endGuide(drag);
		if (drag.kind === 'move' && !drag.moved && drag.drill) deck.selection = [drag.drill];
		siteHint = null;
		drag = null;
		guides = [];
		marquee = null;
	}

	/** Double-click resolves the element under the pointer (pointer capture retargets the event to the surface). */
	function dblSurface(e: MouseEvent) {
		const p = toLogical(e);
		const el = [...slide.elements].reverse().find((x) => !x.locked && p.x >= x.x && p.x <= x.x + x.w && p.y >= x.y && p.y <= x.y + Math.max(x.h, 8));
		if (el) dbl(e, el);
	}

	function dbl(e: MouseEvent, el: El) {
		e.stopPropagation();
		if (readonly) return;
		if (el.group) deck.selection = [el.id];
		if (el.kind === 'chart') return oneditchart?.(el);
		if (el.kind === 'image') {
			deck.selection = [el.id];
			deck.cropping = el.id;
			return;
		}
		if (el.kind === 'table') {
			const p = toLogical(e);
			const hit = cellAt(el, p.x - el.x, p.y - el.y);
			if (hit) startCell(el.id, hit.r, hit.c);
			return;
		}
		if (el.kind !== 'shape' || isLineGeom(el.geom)) return;
		deck.startEditing(el.id);
	}

	function startCell(id: string, r: number, c: number) {
		deck.cellSel = { r1: r, c1: c, r2: r, c2: c };
		deck.startEditing(id, `${r}:${c}`);
	}

	// ---------- Keyboard & clipboard ----------

	const MARK = 'mai-slides:';

	function key(e: KeyboardEvent) {
		if (deck.editing) return;
		const mod = e.ctrlKey || e.metaKey;
		const k = e.key;
		if (mod && k.toLowerCase() === 'z' && !e.shiftKey) {
			e.preventDefault();
			deck.undo();
			return;
		}
		if (mod && (k.toLowerCase() === 'y' || (k.toLowerCase() === 'z' && e.shiftKey))) {
			e.preventDefault();
			deck.redo();
			return;
		}
		if (k === 'PageDown' || (!deck.selection.length && (k === 'ArrowDown' || k === 'ArrowRight'))) {
			e.preventDefault();
			deck.go(deck.current + 1);
			return;
		}
		if (k === 'PageUp' || (!deck.selection.length && (k === 'ArrowUp' || k === 'ArrowLeft'))) {
			e.preventDefault();
			deck.go(deck.current - 1);
			return;
		}
		if (deck.cropping && (k === 'Escape' || k === 'Enter')) {
			e.preventDefault();
			deck.cropping = null;
			return;
		}
		if (k === 'Escape') {
			if (deck.painter) {
				deck.painter = null;
				return;
			}
			deck.selection = [];
			return;
		}
		if (mod && k.toLowerCase() === 'a') {
			e.preventDefault();
			deck.selection = slide.elements.filter((x) => !x.locked).map((x) => x.id);
			return;
		}
		if (readonly) return;
		const tsel = deck.cellSel && deck.selected[0]?.kind === 'table' ? deck.selected[0] : null;
		if (tsel && deck.cellSel && (k === 'Delete' || k === 'Backspace')) {
			e.preventDefault();
			const g = deck.cellSel;
			deck.updateTable(tsel.id, (tb) => setCells(tb, g, { text: undefined }));
			return;
		}
		if (tsel && deck.cellSel && (k === 'Enter' || k === 'F2')) {
			e.preventDefault();
			startCell(tsel.id, deck.cellSel.r1, deck.cellSel.c1);
			return;
		}
		if ((k === 'Delete' || k === 'Backspace') && deck.selection.length) {
			e.preventDefault();
			deck.removeSelected();
			return;
		}
		if (mod && k.toLowerCase() === 'd') {
			e.preventDefault();
			deck.duplicateSelected();
			return;
		}
		if (mod && k.toLowerCase() === 'g') {
			e.preventDefault();
			if (e.shiftKey) deck.ungroup();
			else deck.group();
			return;
		}
		if (k.startsWith('Arrow') && deck.selection.length) {
			e.preventDefault();
			const step = e.shiftKey ? 10 : 1;
			const dx = k === 'ArrowLeft' ? -step : k === 'ArrowRight' ? step : 0;
			const dy = k === 'ArrowUp' ? -step : k === 'ArrowDown' ? step : 0;
			deck.updateElements(deck.selection, (el) => ({ ...el, x: el.x + dx, y: el.y + dy }), 'nudge');
			return;
		}
		if (k === 'Enter' && deck.selection.length === 1) {
			const el = deck.selected[0];
			if (el.kind === 'shape' && !isLineGeom(el.geom)) {
				e.preventDefault();
				deck.startEditing(el.id);
			} else if (el.kind === 'table') {
				e.preventDefault();
				startCell(el.id, 0, 0);
			} else if (el.kind === 'chart') {
				e.preventDefault();
				oneditchart?.(el);
			}
		}
	}

	/** Last elements copied in this app (the context menu pastes them when the system clipboard can't be read). */
	let copied = '';

	function onCopy(e: ClipboardEvent, cut = false) {
		if (deck.editing || !deck.selection.length) return;
		e.preventDefault();
		copied = MARK + JSON.stringify($state.snapshot(deck.selected));
		e.clipboardData?.setData('text/plain', copied);
		if (cut && !readonly) deck.removeSelected();
	}

	/** Copy/cut from the context menu (no ClipboardEvent): system clipboard when allowed + the in-app copy. */
	function menuCopy(cut = false) {
		if (!deck.selection.length) return;
		copied = MARK + JSON.stringify($state.snapshot(deck.selected));
		void navigator.clipboard?.writeText(copied).catch(() => {});
		if (cut && !readonly) deck.removeSelected();
	}

	async function menuPaste() {
		if (readonly) return;
		let text = '';
		try {
			text = (await navigator.clipboard?.readText()) ?? '';
		} catch {
			text = '';
		}
		if (!text) text = copied;
		if (!text) return toast.info(t().ctx.pasteDenied);
		pasteText(text);
	}

	function pasteText(text: string) {
		if (text.startsWith(MARK)) {
			try {
				deck.addMany(cloneEls(JSON.parse(text.slice(MARK.length)) as El[], 16));
			} catch {
				/* not ours */
			}
			return;
		}
		if (text.trim()) deck.add(textBox(Math.round(size.w * 0.2), Math.round(size.h * 0.4), Math.round(size.w * 0.6), 80, text));
	}

	// ---------- Context menu ----------

	let menuAt = $state<MenuAt | null>(null);

	/** Right click / long press: select what is under the pointer (and the table cell), then open the menu. */
	function onContext(e: MouseEvent) {
		// While typing in a box the browser menu stays (spelling, input methods).
		if ((e.target as HTMLElement).closest('[contenteditable="true"]')) return;
		if (!surface) return;
		e.preventDefault();
		if (deck.editing) deck.stopEditing();
		const p = toLogical(e);
		const el = [...slide.elements].reverse().find((x) => !x.locked && p.x >= x.x && p.x <= x.x + x.w && p.y >= x.y && p.y <= x.y + Math.max(x.h, 8));
		if (!el) {
			deck.selection = [];
			deck.cellSel = null;
		} else {
			if (!deck.selection.includes(el.id)) {
				deck.selection = [el.id];
				deck.cellSel = null;
			}
			if (el.kind === 'table' && deck.selection.length === 1) {
				const hit = cellAt(el, p.x - el.x, p.y - el.y);
				const g = deck.cellSel;
				if (hit && !(g && hit.r >= g.r1 && hit.r <= g.r2 && hit.c >= g.c1 && hit.c <= g.c2)) deck.cellSel = { r1: hit.r, c1: hit.c, r2: hit.r, c2: hit.c };
			}
		}
		host?.focus({ preventScroll: true });
		menuAt = { x: e.clientX, y: e.clientY };
	}

	const menuActions = {
		cut: () => menuCopy(true),
		copy: () => menuCopy(),
		paste: () => void menuPaste(),
		editText: () => deck.selected[0] && deck.startEditing(deck.selected[0].id),
		editCell: () => {
			const el = deck.selected[0];
			if (el?.kind === 'table') startCell(el.id, deck.cellSel?.r1 ?? 0, deck.cellSel?.c1 ?? 0);
		},
		editChart: () => {
			const el = deck.selected[0];
			if (el?.kind === 'chart') oneditchart?.(el);
		},
		motion: () => onmotion?.(),
		theme: () => ontheme?.(),
		replaceIcon: () => deck.selected[0] && onreplaceicon?.(deck.selected[0].id)
	};

	async function onPaste(e: ClipboardEvent) {
		if (deck.editing || readonly) return;
		const text = e.clipboardData?.getData('text/plain') ?? '';
		const all = [...(e.clipboardData?.files ?? [])];
		const files = all.filter((f) => f.type.startsWith('image/'));
		const media = all.filter(isMedia);
		e.preventDefault();
		if ((files.length || media.length) && !text) {
			if (files.length) await insertImageFiles(files);
			if (media.length) await insertMediaFiles(media);
			return;
		}
		pasteText(text);
	}

	function textBox(x: number, y: number, w: number, h: number, text = ''): ShapeEl {
		return { id: uid(), kind: 'shape', geom: 'rect', x, y, w, h, rot: 0, fill: { type: 'none' }, line: null, textbox: true, inset: 8, anchor: 'top', textStyle: { font: 'minor', size: 20, color: 'dk1' }, text: text ? textDoc(text) : undefined };
	}

	export async function insertImageFiles(files: File[], at?: { x: number; y: number }) {
		let off = 0;
		const added: El[] = [];
		for (const f of files) {
			const p = await prepareImage(f);
			if (p.reencoded) toast.info(t().object.reencoded(f.name));
			const blobId = await putBlob(fileId, p.blob);
			const { w, h } = fitSize(p.width, p.height, size.w * 0.6, size.h * 0.6);
			const x = at ? Math.round(at.x - w / 2) : Math.round((size.w - w) / 2);
			const y = at ? Math.round(at.y - h / 2) : Math.round((size.h - h) / 2);
			added.push({ id: uid(), kind: 'image', blobId, x: x + off, y: y + off, w, h, rot: 0, alt: f.name.replace(/\.[^.]+$/, '') });
			off += 20;
		}
		deck.addMany(added);
	}

	export async function insertMediaFiles(files: File[], at?: { x: number; y: number }) {
		const added: El[] = [];
		for (const f of files) {
			if (f.size > MAX_MEDIA_BYTES) {
				toast.warn(t().slides.mediaTooBig(f.name));
				continue;
			}
			const kind = mediaKind(f);
			const blobId = await putBlob(fileId, f);
			let posterBlobId: string | undefined;
			let w = 160;
			let h = 160;
			if (kind === 'video') {
				const poster = await videoPoster(f);
				if (poster) posterBlobId = await putBlob(fileId, poster.blob);
				({ w, h } = fitSize(poster?.width ?? 1280, poster?.height ?? 720, size.w * 0.6, size.h * 0.6));
			}
			const x = at ? Math.round(at.x - w / 2) : Math.round((size.w - w) / 2);
			const y = at ? Math.round(at.y - h / 2) : Math.round((size.h - h) / 2);
			const el: MediaEl = { id: uid(), kind: 'media', media: kind, blobId, mime: mediaMime(f), fileName: f.name, posterBlobId, x, y, w, h, rot: 0 };
			added.push(el);
		}
		deck.addMany(added);
	}

	async function onDrop(e: DragEvent) {
		const all = [...(e.dataTransfer?.files ?? [])];
		const files = all.filter((f) => f.type.startsWith('image/'));
		const media = all.filter(isMedia);
		if ((!files.length && !media.length) || readonly) return;
		e.preventDefault();
		if (files.length) await insertImageFiles(files, toLogical(e));
		if (media.length) await insertMediaFiles(media, toLogical(e));
	}

	const sel = $derived(deck.selected);
	const single = $derived(sel.length === 1 ? sel[0] : null);
	const selBox = $derived(sel.length > 1 ? union(sel) : null);
	/** The selection is exactly one group: it gets resize/rotate handles on its box. */
	const grp = $derived(selectedGroup(slide.elements, deck.selection));
	/** A single unrotated line: end handles (glue to connection sites) instead of box handles. */
	const lineSel = $derived(single && isConnector(single) && !single.rot ? single : null);
	/** Motion paths of the selected elements, chained from the element's center (green start, red end like PowerPoint). */
	const motionPaths = $derived.by(() => {
		const out: { d: string; x: number; y: number; end: { x: number; y: number } }[] = [];
		const at = new Map<string, { x: number; y: number }>();
		for (const a of slide.anims ?? []) {
			if (animKind(a) !== 'path' || !a.path || !deck.selection.includes(a.el)) continue;
			const el = slide.elements.find((e) => e.id === a.el);
			if (!el) continue;
			const o = at.get(a.el) ?? { x: el.x + el.w / 2, y: el.y + el.h / 2 };
			const e = pathEnd(a.path);
			out.push({ d: a.path, x: o.x, y: o.y, end: e });
			at.set(a.el, { x: o.x + e.x, y: o.y + e.y });
		}
		return out;
	});
	const DIRS: Dir[] = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];
	const CURSOR: Record<Dir, string> = { n: 'ns-resize', s: 'ns-resize', e: 'ew-resize', w: 'ew-resize', ne: 'nesw-resize', sw: 'nesw-resize', nw: 'nwse-resize', se: 'nwse-resize' };
	const hpos = (d: Dir) => `left:${d.includes('w') ? 0 : d.includes('e') ? 100 : 50}%;top:${d.includes('n') ? 0 : d.includes('s') ? 100 : 50}%`;
	const tf = (el: El) => `${el.rot ? `rotate(${el.rot}deg)` : ''}`;
	const inv = $derived(1 / scale);
</script>

<!-- Keyboard-driven editing surface (application widget): focusable so shortcuts and clipboard work. -->
<!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
<div
	bind:this={host}
	class="relative grid h-full min-h-0 w-full place-items-center overflow-hidden bg-bg outline-none focus-visible:outline-none"
	tabindex="0"
	role="application"
	aria-label={t().slides.slideOf(deck.current + 1, deck.content.slides.length)}
	onkeydown={key}
	oncopy={(e) => onCopy(e)}
	oncut={(e) => onCopy(e, true)}
	onpaste={onPaste}
	ondragover={(e) => e.dataTransfer?.types.includes('Files') && e.preventDefault()}
	ondrop={onDrop}
	oncontextmenu={onContext}
>
	<div class="shadow-[0_1px_3px_rgb(0_0_0/0.2),0_6px_24px_rgb(0_0_0/0.12)]">
		<SlideView content={deck.content} {slide} {scale} placeholders hideTextOf={deck.editing} hideCell={deck.editingCell}>
			<div
				bind:this={surface}
				class="absolute inset-0"
				role="presentation"
				onpointerdown={downSurface}
				onpointermove={move}
				onpointerup={up}
				onpointercancel={up}
				ondblclick={dblSurface}
			>
				{#if showGrid}
					<svg class="pointer-events-none absolute inset-0" width={size.w} height={size.h} aria-hidden="true">
						<defs><pattern id="mai-slide-grid" width={GRID_STEP} height={GRID_STEP} patternUnits="userSpaceOnUse"><path d="M {GRID_STEP} 0 L 0 0 0 {GRID_STEP}" fill="none" stroke="rgb(128 128 128 / 0.35)" stroke-width={inv} /></pattern></defs>
						<rect width="100%" height="100%" fill="url(#mai-slide-grid)" />
					</svg>
				{/if}
				{#each slide.elements.filter((x) => !x.locked) as el (el.id)}
					<div
						class="absolute {deck.painter ? 'cursor-copy' : readonly ? '' : 'cursor-move'}"
						style="left:{el.x}px;top:{el.y}px;width:{Math.max(el.w, 8 * inv)}px;height:{Math.max(el.h, 8 * inv)}px;transform:{tf(el)}"
						role="presentation"
						onpointerdown={(e) => downElement(e, el)}
					></div>
				{/each}
				{#if deck.editing}
					{@const ed = slide.elements.find((x) => x.id === deck.editing)}
					{#key `${deck.editing}|${deck.editingCell}`}
						{#if ed && (ed.kind === 'shape' || ed.kind === 'table')}<TextEditorBox {deck} el={ed} {theme} cell={deck.editingCell} />{/if}
					{/key}
				{/if}
				{#if single?.kind === 'table' && deck.cellSel && !deck.editingCell}
					{@const g = deck.cellSel}
					{@const a = cellBox(single, g.r1, g.c1)}
					{@const b = cellBox(single, g.r2, g.c2)}
					<div class="pointer-events-none absolute bg-[#3b5bdb]/15" style="left:{single.x + a.x}px;top:{single.y + a.y}px;width:{b.x + b.w - a.x}px;height:{b.y + b.h - a.y}px;outline:{2 * inv}px solid #3b5bdb"></div>
				{/if}
				{#each sel as el (el.id)}
					{#if el.id !== lineSel?.id}
						<div class="pointer-events-none absolute" style="left:{el.x}px;top:{el.y}px;width:{el.w}px;height:{el.h}px;transform:{tf(el)};outline:{(grp ? 1 : 2) * inv}px {grp ? 'dashed' : 'solid'} #3b5bdb;outline-offset:{inv}px"></div>
					{/if}
				{/each}
				{#if selBox}
					<div class="pointer-events-none absolute" style="left:{selBox.x}px;top:{selBox.y}px;width:{selBox.w}px;height:{selBox.h}px;outline:{(grp ? 2 : 1) * inv}px {grp ? 'solid' : 'dashed'} #3b5bdb"></div>
				{/if}
				{#if motionPaths.length}
					<svg class="pointer-events-none absolute inset-0 overflow-visible" width={size.w} height={size.h} aria-hidden="true">
						{#each motionPaths as m, i (i)}
							<g transform="translate({m.x} {m.y})">
								<path d={m.d} fill="none" stroke="#2f9e44" stroke-width={2 * inv} stroke-dasharray="{6 * inv} {4 * inv}" />
								<circle r={5 * inv} fill="#2f9e44" />
								<circle cx={m.end.x} cy={m.end.y} r={5 * inv} fill="#e03131" />
							</g>
						{/each}
					</svg>
				{/if}
				{#if grp && selBox && !readonly}
					<div class="pointer-events-none absolute" style="left:{selBox.x}px;top:{selBox.y}px;width:{selBox.w}px;height:{selBox.h}px">
						{#each DIRS as d (d)}
							<span
								class="pointer-events-auto absolute rounded-full border-white bg-[#3b5bdb]"
								style="{hpos(d)};width:{10 * inv}px;height:{10 * inv}px;margin:{-5 * inv}px;border-width:{1.5 * inv}px;cursor:{CURSOR[d]}"
								onpointerdown={(e) => downGroupHandle(e, d)}
								role="presentation"
								data-group-handle={d}
							></span>
						{/each}
						<span class="absolute left-1/2 bg-[#3b5bdb]" style="top:{-22 * inv}px;width:{inv}px;height:{17 * inv}px"></span>
						<span
							class="pointer-events-auto absolute left-1/2 cursor-grab rounded-full border-white bg-[#3b5bdb]"
							style="top:{-28 * inv}px;width:{12 * inv}px;height:{12 * inv}px;margin-left:{-6 * inv}px;border-width:{1.5 * inv}px"
							title={t().slides.rotate}
							onpointerdown={downGroupRotate}
							role="presentation"
						></span>
					</div>
				{/if}
				{#if lineSel && !readonly}
					{@const ends = lineEnds(lineSel)}
					{#each (['a', 'b'] as const) as k (k)}
						<span
							class="absolute cursor-crosshair rounded-full {lineSel.conn?.[k] ? 'border-white bg-[#2f9e44]' : 'border-[#3b5bdb] bg-white'}"
							style="left:{ends[k].x}px;top:{ends[k].y}px;width:{12 * inv}px;height:{12 * inv}px;margin:{-6 * inv}px;border-width:{2 * inv}px"
							onpointerdown={(e) => downEnd(e, k)}
							role="presentation"
							data-line-end={k}
						></span>
					{/each}
				{/if}
				{#if siteHint}
					{#each sites(siteHint.el) as pt, i (i)}
						<span class="pointer-events-none absolute rounded-full border-white {siteHint.active === i ? 'bg-[#2f9e44]' : 'bg-[#3b5bdb]'}" style="left:{pt.x}px;top:{pt.y}px;width:{(siteHint.active === i ? 12 : 8) * inv}px;height:{(siteHint.active === i ? 12 : 8) * inv}px;margin:{(siteHint.active === i ? -6 : -4) * inv}px;border-width:{1.5 * inv}px"></span>
					{/each}
				{/if}
				{#if single?.kind === 'image' && deck.cropping === single.id && !readonly}
					{@const F = fullRect(single)}
					{@const url = mediaUrl(single.blobId)}
					<!-- Crop mode: the whole picture faded around the visible box; dark handles move the box edges. -->
					<div class="pointer-events-none absolute" style="left:{single.x}px;top:{single.y}px;width:{single.w}px;height:{single.h}px;transform:{tf(single)}">
						{#if url}<img src={url} alt="" class="absolute max-w-none opacity-35" style="left:{F.x}px;top:{F.y}px;width:{F.w}px;height:{F.h}px" />{/if}
						<div class="absolute" style="left:{F.x}px;top:{F.y}px;width:{F.w}px;height:{F.h}px;outline:{inv}px dashed #3b5bdb"></div>
						<div class="absolute inset-0" style="outline:{2 * inv}px solid #3b5bdb"></div>
						{#each DIRS as d (d)}
							<span
								class="pointer-events-auto absolute border-white bg-[#111]"
								style="{hpos(d)};width:{(d.length === 2 ? 14 : d === 'n' || d === 's' ? 22 : 6) * inv}px;height:{(d.length === 2 ? 14 : d === 'e' || d === 'w' ? 22 : 6) * inv}px;transform:translate(-50%,-50%);border-width:{1.5 * inv}px;cursor:{CURSOR[d]}"
								onpointerdown={(e) => downCrop(e, d)}
								role="presentation"
							></span>
						{/each}
					</div>
				{/if}
				{#if single && !lineSel && !readonly && deck.editing !== single.id && deck.cropping !== single.id}
					<div class="pointer-events-none absolute" style="left:{single.x}px;top:{single.y}px;width:{single.w}px;height:{single.h}px;transform:{tf(single)}">
						{#each DIRS as d (d)}
							<span
								class="pointer-events-auto absolute rounded-full border-white bg-[#3b5bdb]"
								style="{hpos(d)};width:{10 * inv}px;height:{10 * inv}px;margin:{-5 * inv}px;border-width:{1.5 * inv}px;cursor:{CURSOR[d]}"
								onpointerdown={(e) => downHandle(e, d)}
								role="presentation"
							></span>
						{/each}
						<span class="absolute left-1/2 bg-[#3b5bdb]" style="top:{-22 * inv}px;width:{inv}px;height:{17 * inv}px"></span>
						<span
							class="pointer-events-auto absolute left-1/2 cursor-grab rounded-full border-white bg-[#3b5bdb]"
							style="top:{-28 * inv}px;width:{12 * inv}px;height:{12 * inv}px;margin-left:{-6 * inv}px;border-width:{1.5 * inv}px"
							title={t().slides.rotate}
							onpointerdown={downRotate}
							role="presentation"
						></span>
					</div>
				{/if}
				{#if showGuides}
					{#each (['x', 'y'] as const) as axis (axis)}
						{#each guideList[axis] as at, i (`${axis}${i}`)}
							{#if !(guideDrag && guideDrag.axis === axis && guideDrag.index === i)}
								<div
									class="absolute {readonly ? 'pointer-events-none' : axis === 'x' ? 'cursor-ew-resize' : 'cursor-ns-resize'}"
									style={axis === 'x' ? `left:${at - 4 * inv}px;top:0;width:${8 * inv}px;height:${size.h}px` : `top:${at - 4 * inv}px;left:0;height:${8 * inv}px;width:${size.w}px`}
									role="separator"
									aria-label={t().slides.guide}
									onpointerdown={(e) => downGuide(e, axis, i)}
									onpointermove={move}
									onpointerup={up}
								>
									<div class="pointer-events-none absolute bg-[#d6336c]" style={axis === 'x' ? `left:${4 * inv}px;top:0;width:${inv}px;height:100%` : `top:${4 * inv}px;left:0;height:${inv}px;width:100%`}></div>
								</div>
							{/if}
						{/each}
					{/each}
				{/if}
				{#if guideDrag}
					<div class="pointer-events-none absolute bg-[#d6336c]" style={guideDrag.axis === 'x' ? `left:${guideDrag.at}px;top:0;width:${inv}px;height:${size.h}px` : `top:${guideDrag.at}px;left:0;height:${inv}px;width:${size.w}px`}></div>
				{/if}
				{#each guides as g, i (i)}
					<div class="pointer-events-none absolute bg-[#e8590c]" style={g.axis === 'x' ? `left:${g.at}px;top:0;width:${inv}px;height:${size.h}px` : `top:${g.at}px;left:0;height:${inv}px;width:${size.w}px`}></div>
				{/each}
				{#if marquee}
					<div class="pointer-events-none absolute bg-[#3b5bdb]/10" style="left:{marquee.x}px;top:{marquee.y}px;width:{marquee.w}px;height:{marquee.h}px;outline:{inv}px solid #3b5bdb"></div>
				{/if}
			</div>
		</SlideView>
	</div>
	{#if showRuler}
		<!-- Rulers: drag from the top ruler = horizontal guide, from the left ruler = vertical guide. -->
		<svg class="absolute top-0 left-0 cursor-ns-resize text-faint select-none" width={box.w} height="18" role="presentation" onpointerdown={(e) => downGuide(e, 'y', -1)} onpointermove={move} onpointerup={up}>
			<rect width={box.w} height="18" class="fill-surface" />
			<rect x={ox} width={size.w * scale} height="18" class="fill-surface-2" />
			{#each ticksX as tk, i (i)}
				<line x1={ox + tk.at * scale} x2={ox + tk.at * scale} y1={tk.major ? 9 : 13} y2="18" stroke="currentColor" stroke-width="1" />
				{#if tk.label}<text x={ox + tk.at * scale + 2} y="9" font-size="9" fill="currentColor">{tk.label}</text>{/if}
			{/each}
			<line x1="0" x2={box.w} y1="17.5" y2="17.5" class="stroke-line" />
		</svg>
		<svg class="absolute top-0 left-0 cursor-ew-resize text-faint select-none" width="18" height={box.h} role="presentation" onpointerdown={(e) => downGuide(e, 'x', -1)} onpointermove={move} onpointerup={up}>
			<rect width="18" height={box.h} class="fill-surface" />
			<rect y={oy} width="18" height={size.h * scale} class="fill-surface-2" />
			{#each ticksY as tk, i (i)}
				<line y1={oy + tk.at * scale} y2={oy + tk.at * scale} x1={tk.major ? 9 : 13} x2="18" stroke="currentColor" stroke-width="1" />
				{#if tk.label}<text x="2" y={oy + tk.at * scale + 10} font-size="9" fill="currentColor">{tk.label}</text>{/if}
			{/each}
			<line y1="0" y2={box.h} x1="17.5" x2="17.5" class="stroke-line" />
			<rect width="18" height="18" class="fill-surface" />
		</svg>
	{/if}
</div>

<CanvasMenu {deck} at={menuAt} {readonly} onclose={() => (menuAt = null)} actions={menuActions} />
