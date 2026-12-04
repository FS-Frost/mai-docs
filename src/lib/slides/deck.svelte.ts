// Presentation controller: immutable content snapshots with undo/redo, current slide, selection, text editing.
import type { Editor } from '@tiptap/core';
import { untrack } from 'svelte';
import { applyLayout, newSlide } from './layouts.ts';
import { resize } from './layouts.ts';
import { uid, type Anim, type AnimEffect, type El, type LayoutKind, type Slide, type SlidesContent, type TableEl, type Theme, type Transition } from './model.ts';
import type { CellRange } from './table.ts';
import type { ElStyle } from './tools.ts';
import { moveSectionBefore, moveSlideBefore, sectionsOf, type SectionRange } from './sections.ts';
import { routeConnectors } from './connectors.ts';
import { cloneEls, groupEls, ungroupEls } from './groups.ts';
import { animKind, hasDir, instant, pathFor } from './motion.ts';
import type { AnimKind } from './model.ts';

const HISTORY = 100;
const COALESCE_MS = 1200;

export class Deck {
	content = $state.raw<SlidesContent>(null as unknown as SlidesContent);
	current = $state(0);
	selection = $state<string[]>([]);
	/** Element whose text is being edited (Tiptap editor mounted on it). */
	editing = $state<string | null>(null);
	/** Table cell being edited ("r:c") when `editing` is a table. */
	editingCell = $state<string | null>(null);
	/** Selected cell range of the selected table. */
	cellSel = $state<CellRange | null>(null);
	textEditor = $state.raw<Editor | null>(null);
	/** Bumped on every transaction of the text editor (toolbar active states). */
	textVer = $state(0);
	/** Paint format: the look copied from an element, applied to the next one clicked (sticky = until Esc). */
	painter = $state.raw<{ style: ElStyle; sticky: boolean } | null>(null);
	/** Image in visual crop mode. */
	cropping = $state<string | null>(null);
	canUndo = $state(false);
	canRedo = $state(false);
	onChange: () => void = () => {};

	private undoStack: { c: SlidesContent; at: number; key?: string; cur: number }[] = [];
	private redoStack: { c: SlidesContent; cur: number }[] = [];

	constructor(c: SlidesContent) {
		this.content = c;
	}

	get slide(): Slide {
		return this.content.slides[Math.min(this.current, this.content.slides.length - 1)];
	}

	get selected(): El[] {
		const ids = new Set(this.selection);
		return this.slide.elements.filter((e) => ids.has(e.id));
	}

	// ---------- History ----------

	/** Replaces the content; consecutive commits with the same key within 1.2 s are one undo step (typing). */
	commit(next: SlidesContent, key?: string) {
		const now = Date.now();
		const top = this.undoStack[this.undoStack.length - 1];
		if (!(key && top?.key === key && now - top.at < COALESCE_MS)) {
			this.undoStack.push({ c: this.content, at: now, key, cur: this.current });
			if (this.undoStack.length > HISTORY) this.undoStack.shift();
		} else top.at = now;
		this.redoStack = [];
		this.content = next;
		this.flags();
		untrack(() => this.onChange());
	}

	undo() {
		const e = this.undoStack.pop();
		if (!e) return;
		this.redoStack.push({ c: this.content, cur: this.current });
		this.content = e.c;
		this.current = Math.min(e.cur, e.c.slides.length - 1);
		this.cleanSelection();
		this.flags();
		this.onChange();
	}

	redo() {
		const e = this.redoStack.pop();
		if (!e) return;
		this.undoStack.push({ c: this.content, at: 0, cur: this.current });
		this.content = e.c;
		this.current = Math.min(e.cur, e.c.slides.length - 1);
		this.cleanSelection();
		this.flags();
		this.onChange();
	}

	private flags() {
		this.canUndo = this.undoStack.length > 0;
		this.canRedo = this.redoStack.length > 0;
	}

	private cleanSelection() {
		const ids = new Set(this.slide.elements.map((e) => e.id));
		this.selection = this.selection.filter((s) => ids.has(s));
		if (this.editing && !ids.has(this.editing)) this.stopEditing();
		if (this.cellSel && !(this.selection.length === 1 && this.selected[0]?.kind === 'table')) this.cellSel = null;
	}

	// ---------- Slides ----------

	private setSlides(slides: Slide[], key?: string) {
		this.commit({ ...this.content, slides }, key);
	}

	updateSlide(fn: (s: Slide) => Slide, key?: string, index = this.current) {
		this.setSlides(
			this.content.slides.map((s, i) => (i === index ? fn(s) : s)),
			key
		);
	}

	go(i: number) {
		const n = Math.max(0, Math.min(this.content.slides.length - 1, i));
		if (n === this.current) return;
		this.stopEditing();
		this.cropping = null;
		this.current = n;
		this.selection = [];
		this.cellSel = null;
	}

	addSlide(kind: LayoutKind, after = this.current) {
		const s = newSlide(this.content, kind);
		const slides = [...this.content.slides];
		slides.splice(after + 1, 0, s);
		this.stopEditing();
		this.setSlides(slides);
		this.current = after + 1;
		this.selection = [];
	}

	duplicateSlide(i = this.current) {
		const src = this.content.slides[i];
		const ids = new Map(src.elements.map((e) => [e.id, uid()]));
		const copy: Slide = {
			...structuredClone(src),
			id: uid(),
			elements: src.elements.map((e) => ({ ...structuredClone(e), id: ids.get(e.id)! })),
			anims: src.anims?.map((a) => ({ ...a, id: uid(), el: ids.get(a.el) ?? a.el })),
			timingXml: undefined,
			animsFrom: undefined
		};
		const slides = [...this.content.slides];
		slides.splice(i + 1, 0, copy);
		this.setSlides(slides);
		this.current = i + 1;
	}

	deleteSlide(i = this.current) {
		if (this.content.slides.length <= 1) return false;
		this.stopEditing();
		this.setSlides(this.content.slides.filter((_, k) => k !== i));
		this.current = Math.min(this.current, this.content.slides.length - 1);
		this.selection = [];
		return true;
	}

	/** Moves slide `from` to index `to` (section breaks stay in place). */
	moveSlide(from: number, to: number) {
		if (from === to) return;
		this.moveSlideBefore(from, to > from ? to + 1 : to);
	}

	/** Moves slide `from` before the slide at `before`; `intoSection` = first slide of the section starting there. */
	moveSlideBefore(from: number, before: number, intoSection = false) {
		const r = moveSlideBefore(this.content.slides, from, before, intoSection);
		if (r.slides === this.content.slides) return;
		this.setSlides(r.slides);
		this.current = r.index;
	}

	setLayout(kind: LayoutKind) {
		this.updateSlide((s) => applyLayout(this.content, s, kind));
	}

	setNotes(text: string) {
		this.updateSlide((s) => ({ ...s, notes: text }), `notes:${this.slide.id}`);
	}

	// ---------- Elements ----------

	updateElements(ids: string[], fn: (e: El) => El, key?: string) {
		const set = new Set(ids);
		// Connectors glued to the changed elements follow them.
		this.updateSlide((s) => ({ ...s, elements: routeConnectors(s.elements.map((e) => (set.has(e.id) ? fn(e) : e)), set) }), key);
	}

	patch(ids: string[], p: Partial<El>, key?: string) {
		this.updateElements(ids, (e) => ({ ...e, ...p }) as El, key);
	}

	add(el: El) {
		this.updateSlide((s) => ({ ...s, elements: [...s.elements, el] }));
		this.selection = [el.id];
	}

	addMany(els: El[]) {
		if (!els.length) return;
		this.updateSlide((s) => ({ ...s, elements: [...s.elements, ...els] }));
		this.selection = els.map((e) => e.id);
	}

	removeSelected() {
		const ids = new Set(this.selection);
		if (!ids.size) return;
		this.stopEditing();
		this.updateSlide((s) => ({ ...s, elements: routeConnectors(s.elements.filter((e) => !ids.has(e.id)), new Set()), anims: s.anims?.filter((a) => !ids.has(a.el)) }));
		this.selection = [];
		this.cellSel = null;
	}

	duplicateSelected(offset = 16) {
		this.addMany(cloneEls(this.selected, offset));
	}

	/** Groups the selection (Ctrl+G); members become contiguous in z-order. */
	group() {
		const r = groupEls(this.slide.elements, this.selection);
		if (!r) return false;
		this.updateSlide((s) => ({ ...s, elements: r.elements }));
		this.selection = r.ids;
		return true;
	}

	/** Ungroups the groups touched by the selection (Ctrl+Shift+G). */
	ungroup() {
		const els = ungroupEls(this.slide.elements, this.selection);
		if (els.every((e, i) => e === this.slide.elements[i])) return false;
		this.updateSlide((s) => ({ ...s, elements: els }));
		return true;
	}

	/** z-order: 'front' | 'back' | 'forward' | 'backward'. */
	arrange(dir: 'front' | 'back' | 'forward' | 'backward') {
		const ids = new Set(this.selection);
		this.updateSlide((s) => {
			const els = [...s.elements];
			if (dir === 'front') return { ...s, elements: [...els.filter((e) => !ids.has(e.id)), ...els.filter((e) => ids.has(e.id))] };
			if (dir === 'back') return { ...s, elements: [...els.filter((e) => ids.has(e.id)), ...els.filter((e) => !ids.has(e.id))] };
			if (dir === 'forward') {
				for (let i = els.length - 2; i >= 0; i--) if (ids.has(els[i].id) && !ids.has(els[i + 1].id)) [els[i], els[i + 1]] = [els[i + 1], els[i]];
			} else for (let i = 1; i < els.length; i++) if (ids.has(els[i].id) && !ids.has(els[i - 1].id)) [els[i], els[i - 1]] = [els[i - 1], els[i]];
			return { ...s, elements: els };
		});
	}

	/** Align selected elements (to each other, or to the slide when only one is selected). */
	align(how: 'left' | 'center' | 'right' | 'top' | 'middle' | 'bottom') {
		const sel = this.selected;
		if (!sel.length) return;
		const box =
			sel.length === 1
				? { x: 0, y: 0, w: this.content.size.w, h: this.content.size.h }
				: (() => {
						const x1 = Math.min(...sel.map((e) => e.x));
						const y1 = Math.min(...sel.map((e) => e.y));
						return { x: x1, y: y1, w: Math.max(...sel.map((e) => e.x + e.w)) - x1, h: Math.max(...sel.map((e) => e.y + e.h)) - y1 };
					})();
		this.updateElements(this.selection, (e) => {
			switch (how) {
				case 'left':
					return { ...e, x: box.x };
				case 'center':
					return { ...e, x: Math.round(box.x + (box.w - e.w) / 2) };
				case 'right':
					return { ...e, x: box.x + box.w - e.w };
				case 'top':
					return { ...e, y: box.y };
				case 'middle':
					return { ...e, y: Math.round(box.y + (box.h - e.h) / 2) };
				case 'bottom':
					return { ...e, y: box.y + box.h - e.h };
			}
		});
	}

	distribute(axis: 'h' | 'v') {
		const sel = [...this.selected].sort((a, b) => (axis === 'h' ? a.x - b.x : a.y - b.y));
		if (sel.length < 3) return;
		const first = sel[0];
		const last = sel[sel.length - 1];
		const total = sel.reduce((n, e) => n + (axis === 'h' ? e.w : e.h), 0);
		const span = axis === 'h' ? last.x + last.w - first.x : last.y + last.h - first.y;
		const gap = (span - total) / (sel.length - 1);
		let at = axis === 'h' ? first.x : first.y;
		const pos = new Map<string, number>();
		for (const e of sel) {
			pos.set(e.id, Math.round(at));
			at += (axis === 'h' ? e.w : e.h) + gap;
		}
		this.updateElements(this.selection, (e) => (axis === 'h' ? { ...e, x: pos.get(e.id)! } : { ...e, y: pos.get(e.id)! }));
	}

	updateTable(id: string, fn: (t: TableEl) => TableEl, key?: string) {
		this.updateElements([id], (e) => (e.kind === 'table' ? fn(e) : e), key);
	}

	// ---------- Transitions & animations ----------

	setTransition(tr: Transition | undefined, all = false) {
		if (all) this.setSlides(this.content.slides.map((s) => ({ ...s, transition: tr })));
		else this.updateSlide((s) => ({ ...s, transition: tr }));
	}

	private setAnims(fn: (a: Anim[]) => Anim[], key?: string) {
		this.updateSlide((s) => ({ ...s, anims: fn(s.anims ?? []) }), key);
	}

	/** Adds an animation to the selected elements (an element keeps one entrance and one exit; emphasis and paths add up). */
	addAnim(effect: AnimEffect, kind: AnimKind = 'entr') {
		const ids = this.selection;
		if (!ids.length) return;
		const single = kind === 'entr' || kind === 'exit';
		this.setAnims((list) => [
			...list.filter((a) => !(single && ids.includes(a.el) && animKind(a) === kind)),
			...ids.map((el, i) => {
				const a: Anim = { id: uid(), el, effect, dur: 0, trigger: i === 0 ? 'click' : 'with' };
				if (kind !== 'entr') a.kind = kind;
				a.dur = instant(a) ? 0 : kind === 'emph' ? 1000 : kind === 'path' ? 2000 : 500;
				if (hasDir(a)) a.dir = kind === 'path' ? 'r' : 'd';
				if (kind === 'path') {
					a.dist = 200;
					a.path = pathFor(effect, a.dir, a.dist);
				}
				return a;
			})
		]);
	}

	updateAnim(id: string, p: Partial<Anim>) {
		this.setAnims((list) => list.map((a) => (a.id === id ? { ...a, ...p } : a)), `anim:${id}`);
	}

	removeAnim(id: string) {
		this.setAnims((list) => list.filter((a) => a.id !== id));
	}

	moveAnim(id: string, dir: -1 | 1) {
		this.setAnims((list) => {
			const i = list.findIndex((a) => a.id === id);
			const j = i + dir;
			if (i < 0 || j < 0 || j >= list.length) return list;
			const out = [...list];
			[out[i], out[j]] = [out[j], out[i]];
			return out;
		});
	}

	// ---------- Sections ----------

	/** Slides grouped by section (a section starts at a slide with `section`; slides before the first one have none). */
	get sections(): SectionRange[] {
		return sectionsOf(this.content.slides);
	}

	setSection(i: number, name: string | undefined) {
		this.updateSlide((s) => {
			const next = { ...s, section: name };
			if (name === undefined) delete next.section;
			return next;
		}, undefined, i);
	}

	/** Moves a whole section (its slides) before the section that starts at `toStart` (or to the end). */
	moveSection(start: number, toStart: number) {
		const slides = moveSectionBefore(this.content.slides, start, toStart);
		if (slides === this.content.slides) return;
		const cur = this.content.slides[this.current];
		this.setSlides(slides);
		this.current = Math.max(0, slides.indexOf(cur));
	}

	// ---------- Guides ----------

	setGuides(g: { x: number[]; y: number[] }) {
		const clean = (a: number[]) => [...new Set(a.map(Math.round))].sort((p, q) => p - q);
		this.commit({ ...this.content, guides: { x: clean(g.x), y: clean(g.y) } });
	}

	// ---------- Theme / size ----------

	setTheme(theme: Theme) {
		this.commit({ ...this.content, theme });
	}

	setSize(w: number, h: number) {
		if (w === this.content.size.w && h === this.content.size.h) return;
		this.commit(resize(this.content, w, h));
	}

	// ---------- Text editing ----------

	startEditing(id: string, cell?: string) {
		this.selection = [id];
		this.editing = id;
		this.editingCell = cell ?? null;
	}

	stopEditing() {
		this.editing = null;
		this.editingCell = null;
		this.textEditor = null;
	}
}

export function newDeckContent(theme: Theme, size: { w: number; h: number } = { w: 1280, h: 720 }): SlidesContent {
	const c: SlidesContent = { v: 1, size, theme, slides: [] };
	c.slides.push(newSlide(c, 'title'));
	return c;
}
