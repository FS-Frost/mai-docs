<script lang="ts">
	// PDF viewer: pdf.js PDFViewer (scrolling, text layer for selection and search, form fields, page/spread modes)
	// plus our own annotation layer per page. Annotations live in PDF space (see pdf/model.ts) and are drawn through
	// each page's viewport, so zoom and rotation just redraw them. Page rotations are baked into the document the
	// parent passes (pdf/export.ts rotatedPdf), so a rotation reloads `doc`.
	import 'pdfjs-dist/web/pdf_viewer.css';
	import { onDestroy, onMount, tick } from 'svelte';
	import { annotBox, moveAnnot, simplify, type PdfAnnot, type Pt, type Quad } from '../../pdf/model.ts';

	export type Tool = 'select' | 'highlight' | 'draw' | 'erase' | 'text' | 'note' | 'place';
	export type ViewMode = { spread: 0 | 1; scroll: 'continuous' | 'page'; fit: 'page-width' | 'page-fit' };
	type PDFDocumentProxy = import('pdfjs-dist').PDFDocumentProxy;
	type Viewport = { scale: number; rotation: number; width: number; height: number; convertToPdfPoint: (x: number, y: number) => number[]; convertToViewportPoint: (x: number, y: number) => number[] };
	type TextAnnot = Extract<PdfAnnot, { kind: 'note' | 'text' }>;

	let {
		doc,
		annots,
		tool,
		color,
		inkWidth,
		textSize = 14,
		textColor = '#000000',
		view,
		startPage = 1,
		speaking = null,
		readonly = false,
		selected = $bindable<string | null>(null),
		onchange,
		onfields,
		onnote,
		onplace,
		onpage,
		onmatches,
		oneditnote
	}: {
		doc: PDFDocumentProxy;
		annots: PdfAnnot[];
		tool: Tool;
		color: string;
		inkWidth: number;
		textSize?: number;
		textColor?: string;
		view: ViewMode;
		startPage?: number;
		/** Paragraph being read aloud (highlighted). */
		speaking?: { page: number; box: { x1: number; y1: number; x2: number; y2: number } } | null;
		readonly?: boolean;
		selected?: string | null;
		onchange: (next: PdfAnnot[], key?: string) => void;
		onfields: () => void;
		onnote: (page: number, at: Pt, rot: number) => void;
		onplace: (page: number, at: Pt) => void;
		onpage: (page: number, total: number) => void;
		onmatches: (current: number, total: number) => void;
		oneditnote: (a: TextAnnot) => void;
	} = $props();

	let container = $state<HTMLDivElement>();
	let viewerEl = $state<HTMLDivElement>();
	let viewer: import('pdfjs-dist/web/pdf_viewer.mjs').PDFViewer | null = null;
	let bus: import('pdfjs-dist/web/pdf_viewer.mjs').EventBus | null = null;
	let links: import('pdfjs-dist/web/pdf_viewer.mjs').PDFLinkService | null = null;
	let ready = $state(0);
	let shown: PDFDocumentProxy | null = null;
	let pendingPage = 1;

	export function zoom(kind: 'in' | 'out' | 'width' | 'page' | 'reset') {
		if (!viewer) return;
		if (kind === 'width') viewer.currentScaleValue = 'page-width';
		else if (kind === 'page') viewer.currentScaleValue = 'page-fit';
		else if (kind === 'reset') viewer.currentScale = 1;
		else viewer.currentScale = Math.max(0.25, Math.min(5, viewer.currentScale * (kind === 'in' ? 1.2 : 1 / 1.2)));
	}
	export function goTo(page: number) {
		if (viewer) viewer.currentPageNumber = Math.max(1, Math.min(doc.numPages, page));
	}
	export const currentPage = () => viewer?.currentPageNumber ?? 1;
	export function goToDest(dest: unknown) {
		void links?.goToDestination(dest as string);
	}
	export function find(query: string, again: boolean, previous = false) {
		bus?.dispatch('find', { source: null, type: again ? 'again' : '', query, caseSensitive: false, entireWord: false, highlightAll: true, findPrevious: previous, matchDiacritics: false });
	}

	function applyView() {
		if (!viewer) return;
		viewer.spreadMode = view.spread;
		// pdf.js ScrollMode: 0 vertical (continuous), 3 page by page.
		viewer.scrollMode = view.scroll === 'page' ? 3 : 0;
	}

	onMount(async () => {
		const [{ AnnotationMode }, v] = await Promise.all([import('pdfjs-dist'), import('pdfjs-dist/web/pdf_viewer.mjs')]);
		bus = new v.EventBus();
		links = new v.PDFLinkService({ eventBus: bus });
		const findController = new v.PDFFindController({ eventBus: bus, linkService: links });
		viewer = new v.PDFViewer({ container: container!, viewer: viewerEl!, eventBus: bus, linkService: links, findController, annotationMode: AnnotationMode.ENABLE_FORMS, textLayerMode: 1 });
		links.setViewer(viewer);
		bus.on('pagesinit', () => {
			viewer!.currentScaleValue = view.fit;
			applyView();
			if (pendingPage > 1) viewer!.currentPageNumber = Math.min(pendingPage, doc.numPages);
			onpage(viewer!.currentPageNumber, doc.numPages);
		});
		bus.on('pagerendered', (e: { pageNumber: number }) => draw(e.pageNumber));
		bus.on('pagechanging', (e: { pageNumber: number }) => onpage(e.pageNumber, doc.numPages));
		bus.on('updatefindmatchescount', (e: { matchesCount: { current: number; total: number } }) => onmatches(e.matchesCount.current, e.matchesCount.total));
		bus.on('updatefindcontrolstate', (e: { matchesCount?: { current: number; total: number } }) => e.matchesCount && onmatches(e.matchesCount.current, e.matchesCount.total));
		// Fit modes follow the container (side panel opened/closed, fullscreen, window resize), like Edge.
		let raf = 0;
		resize = new ResizeObserver(() => {
			cancelAnimationFrame(raf);
			raf = requestAnimationFrame(() => {
				const s = viewer?.currentScaleValue;
				if (viewer?.pdfDocument && (s === 'page-width' || s === 'page-fit' || s === 'auto')) viewer.currentScaleValue = s;
			});
		});
		resize.observe(container!);
		ready++;
	});
	let resize: ResizeObserver | null = null;

	// (Re)load the document: first time and after a rotation (the parent passes a new doc), keeping the page.
	$effect(() => {
		const d = doc;
		void ready;
		if (!viewer || !links || d === shown) return;
		pendingPage = shown ? viewer.currentPageNumber : startPage;
		shown = d;
		// Called when a form value changes (pdf.js types declare the hook as null).
		(d.annotationStorage as unknown as { onSetModified: () => void }).onSetModified = () => {
			onfields();
			d.annotationStorage.resetModified();
		};
		viewer.setDocument(d);
		links.setDocument(d);
	});

	$effect(() => {
		void view.spread;
		void view.scroll;
		applyView();
	});
	$effect(() => {
		const f = view.fit;
		if (viewer?.pdfDocument) viewer.currentScaleValue = f;
	});

	onDestroy(() => {
		resize?.disconnect();
		viewer?.setDocument(null as unknown as PDFDocumentProxy);
		viewer = null;
	});

	// ---------- Annotation layer ----------

	const pageView = (n: number) => viewer?.getPageView(n - 1) as { div: HTMLDivElement; viewport: Viewport } | undefined;
	const toPdf = (vp: Viewport, x: number, y: number): Pt => {
		const [px, py] = vp.convertToPdfPoint(x, y);
		return { x: Math.round(px * 100) / 100, y: Math.round(py * 100) / 100 };
	};
	const toView = (vp: Viewport, p: Pt) => {
		const [x, y] = vp.convertToViewportPoint(p.x, p.y);
		return { x, y };
	};
	function boxOf(vp: Viewport, a: PdfAnnot) {
		const b = annotBox(a);
		const p1 = toView(vp, { x: b.x1, y: b.y1 });
		const p2 = toView(vp, { x: b.x2, y: b.y2 });
		return { left: Math.min(p1.x, p2.x), top: Math.min(p1.y, p2.y), width: Math.abs(p2.x - p1.x), height: Math.abs(p2.y - p1.y) };
	}

	function layer(n: number): HTMLDivElement | null {
		const pv = pageView(n);
		if (!pv?.div) return null;
		let el = pv.div.querySelector<HTMLDivElement>(':scope > .mai-annots');
		if (!el) {
			el = document.createElement('div');
			el.className = 'mai-annots';
			el.dataset.page = String(n);
			el.addEventListener('pointerdown', (e) => down(e, n));
			el.addEventListener('dblclick', (e) => dbl(e));
			pv.div.appendChild(el);
		}
		return el;
	}

	let live: { page: number; pts: Pt[] } | null = null;
	/** Free text being typed in place. */
	let typing = $state<{ page: number; id: string | null; at: Pt; rot: number; text: string; size: number; color: string } | null>(null);
	let typingEl = $state<HTMLTextAreaElement>();

	function draw(n: number) {
		const el = layer(n);
		const vp = pageView(n)?.viewport;
		if (!el || !vp) return;
		el.dataset.tool = tool;
		el.style.pointerEvents = !readonly && tool !== 'select' && tool !== 'highlight' ? 'auto' : 'none';
		const list = annots.filter((a) => a.page === n && a.id !== typing?.id);
		const ns = 'http://www.w3.org/2000/svg';
		const svg = document.createElementNS(ns, 'svg');
		svg.setAttribute('class', 'mai-annots-svg');
		svg.setAttribute('width', String(vp.width));
		svg.setAttribute('height', String(vp.height));
		const html: HTMLElement[] = [];
		if (speaking && speaking.page === n) {
			const b = boxOf(vp, { id: '', page: n, kind: 'note', color: '', text: '', size: 0, ...speaking.box });
			const r = document.createElementNS(ns, 'rect');
			for (const [k, v] of Object.entries({ x: b.left - 3, y: b.top - 2, width: b.width + 6, height: b.height + 4, rx: 3 })) r.setAttribute(k, String(v));
			r.setAttribute('class', 'mai-speak');
			svg.appendChild(r);
		}
		for (const a of list) {
			const sel = a.id === selected;
			if (a.kind === 'highlight' || a.kind === 'ink') {
				const g = document.createElementNS(ns, 'g');
				g.dataset.id = a.id;
				g.setAttribute('class', `mai-annot${sel ? ' mai-sel' : ''}`);
				if (a.kind === 'highlight')
					for (const q of a.quads) {
						const poly = document.createElementNS(ns, 'polygon');
						poly.setAttribute('points', q.map((p) => toView(vp, p)).map((p) => `${p.x},${p.y}`).join(' '));
						poly.setAttribute('fill', a.color);
						poly.setAttribute('class', 'mai-hl');
						g.appendChild(poly);
					}
				else
					for (const path of a.paths) {
						const pl = document.createElementNS(ns, 'polyline');
						pl.setAttribute('points', path.map((p) => toView(vp, p)).map((p) => `${p.x},${p.y}`).join(' '));
						pl.setAttribute('fill', 'none');
						pl.setAttribute('stroke', a.color);
						pl.setAttribute('stroke-width', String(Math.max(a.width * vp.scale, tool === 'erase' ? 10 : 0)));
						pl.setAttribute('stroke-opacity', '1');
						pl.setAttribute('stroke-linecap', 'round');
						pl.setAttribute('stroke-linejoin', 'round');
						g.appendChild(pl);
					}
				svg.appendChild(g);
				if (sel) {
					const b = boxOf(vp, a);
					const r = document.createElementNS(ns, 'rect');
					for (const [k, v] of Object.entries({ x: b.left - 3, y: b.top - 3, width: b.width + 6, height: b.height + 6 })) r.setAttribute(k, String(v));
					r.setAttribute('class', 'mai-sel-box');
					svg.appendChild(r);
				}
			} else {
				const b = boxOf(vp, a);
				const d = document.createElement(a.kind === 'image' ? 'img' : 'div');
				d.dataset.id = a.id;
				d.className = `mai-annot mai-${a.kind}${sel ? ' mai-sel' : ''}`;
				Object.assign(d.style, { left: `${b.left}px`, top: `${b.top}px`, width: `${b.width}px`, height: `${b.height}px` });
				if (a.kind === 'note' || a.kind === 'text') {
					// Written in a view turned by `rot`; shown turned by the difference with the current view.
					const delta = (((vp.rotation - (a.rot ?? 0)) % 360) + 360) % 360;
					if (delta === 90 || delta === 270) Object.assign(d.style, { width: `${b.height}px`, height: `${b.width}px`, left: `${b.left + (b.width - b.height) / 2}px`, top: `${b.top + (b.height - b.width) / 2}px` });
					if (delta) d.style.transform = `rotate(${delta}deg)`;
					d.textContent = a.text;
					Object.assign(d.style, { fontSize: `${a.size * vp.scale}px`, ...(a.kind === 'note' ? { borderColor: a.color, padding: `${4 * vp.scale}px` } : { color: a.color }) });
				} else if (a.kind === 'image') {
					(d as HTMLImageElement).alt = '';
					(d as HTMLImageElement).draggable = false;
					void imgUrl(a.blobId).then((u) => u && ((d as HTMLImageElement).src = u));
				}
				html.push(d);
			}
		}
		if (live && live.page === n && live.pts.length) {
			const pl = document.createElementNS(ns, 'polyline');
			pl.setAttribute('points', live.pts.map((p) => toView(vp, p)).map((p) => `${p.x},${p.y}`).join(' '));
			pl.setAttribute('fill', 'none');
			pl.setAttribute('stroke', color);
			pl.setAttribute('stroke-width', String(inkWidth * vp.scale));
			pl.setAttribute('stroke-linecap', 'round');
			svg.appendChild(pl);
		}
		const keep = el.querySelector('.mai-typing');
		el.replaceChildren(svg, ...html, ...(keep ? [keep] : []));
		// Select and eraser modes: the annotations take the pointer (the rest of the page keeps text selection and forms).
		for (const x of el.querySelectorAll<HTMLElement | SVGElement>('.mai-annot')) x.style.pointerEvents = !readonly && (tool === 'select' || tool === 'erase') ? 'auto' : 'none';
	}

	const urls = new Map<string, Promise<string | undefined>>();
	function imgUrl(id: string) {
		let p = urls.get(id);
		if (!p) {
			p = import('../../storage/blobs.ts').then((m) => m.urlFor(id));
			urls.set(id, p);
		}
		return p;
	}

	function redrawAll() {
		if (!viewer?.pdfDocument) return;
		for (let n = 1; n <= doc.numPages; n++) if (pageView(n)?.div?.querySelector('.canvasWrapper, canvas')) draw(n);
	}

	$effect(() => {
		void annots;
		void tool;
		void selected;
		void color;
		void speaking;
		void ready;
		void typing?.id;
		redrawAll();
	});

	// Scroll the paragraph being read into view.
	$effect(() => {
		const s = speaking;
		if (!s || !viewer) return;
		const vp = pageView(s.page)?.viewport;
		const div = pageView(s.page)?.div;
		if (!vp || !div || !container) {
			goTo(s.page);
			return;
		}
		const b = boxOf(vp, { id: '', page: s.page, kind: 'note', color: '', text: '', size: 0, ...s.box });
		const top = div.offsetTop + b.top;
		if (top < container.scrollTop + 40 || top + b.height > container.scrollTop + container.clientHeight - 40) container.scrollTo({ top: top - container.clientHeight / 3, behavior: 'smooth' });
	});

	// ---------- Pointer ----------

	let drag: { id: string; page: number; start: Pt; orig: PdfAnnot; moved: boolean } | null = null;
	let erasing: { removed: Set<string> } | null = null;

	function localXY(e: PointerEvent | MouseEvent, n: number) {
		const r = layer(n)!.getBoundingClientRect();
		return { x: e.clientX - r.left, y: e.clientY - r.top };
	}

	function eraseAt(e: PointerEvent) {
		if (!erasing) return;
		for (const el of document.elementsFromPoint(e.clientX, e.clientY)) {
			const id = (el as HTMLElement).closest?.<HTMLElement>('.mai-annots [data-id]')?.dataset.id;
			if (id && !erasing.removed.has(id)) {
				erasing.removed.add(id);
				(el as HTMLElement).closest<HTMLElement>('[data-id]')!.style.opacity = '0.15';
			}
		}
	}

	function down(e: PointerEvent, n: number) {
		if (readonly || e.button !== 0) return;
		const vp = pageView(n)?.viewport;
		if (!vp) return;
		const { x, y } = localXY(e, n);
		const target = (e.target as Element).closest<HTMLElement | SVGElement>('[data-id]');
		if (typing) return;
		if (tool === 'select') {
			if (!target) return;
			e.preventDefault();
			const id = target.dataset.id!;
			selected = id;
			const a = annots.find((z) => z.id === id);
			if (!a) return;
			drag = { id, page: n, start: toPdf(vp, x, y), orig: a, moved: false };
			window.addEventListener('pointermove', move);
			window.addEventListener('pointerup', up, { once: true });
			return;
		}
		e.preventDefault();
		if (tool === 'erase') {
			erasing = { removed: new Set() };
			eraseAt(e);
			window.addEventListener('pointermove', move);
			window.addEventListener('pointerup', up, { once: true });
			return;
		}
		if (tool === 'note') return onnote(n, toPdf(vp, x, y), vp.rotation);
		if (tool === 'place') return onplace(n, toPdf(vp, x, y));
		if (tool === 'text') return startTyping(n, toPdf(vp, x, y), vp.rotation);
		if (tool === 'draw') {
			live = { page: n, pts: [toPdf(vp, x, y)] };
			window.addEventListener('pointermove', move);
			window.addEventListener('pointerup', up, { once: true });
		}
	}

	function move(e: PointerEvent) {
		if (erasing) return eraseAt(e);
		if (live) {
			const vp = pageView(live.page)?.viewport;
			if (!vp) return;
			const { x, y } = localXY(e, live.page);
			live.pts.push(toPdf(vp, x, y));
			draw(live.page);
		} else if (drag) {
			const vp = pageView(drag.page)?.viewport;
			if (!vp) return;
			const { x, y } = localXY(e, drag.page);
			const p = toPdf(vp, x, y);
			const dx = p.x - drag.start.x;
			const dy = p.y - drag.start.y;
			if (!drag.moved && Math.hypot(dx, dy) * vp.scale < 3) return;
			drag.moved = true;
			const moved = moveAnnot(drag.orig, dx, dy);
			onchange(annots.map((a) => (a.id === drag!.id ? moved : a)), `move:${drag.id}`);
		}
	}

	function up() {
		window.removeEventListener('pointermove', move);
		if (erasing) {
			const removed = erasing.removed;
			erasing = null;
			if (removed.size) onchange(annots.filter((a) => !removed.has(a.id)));
			else redrawAll();
		}
		if (live) {
			const pts = simplify(live.pts);
			const page = live.page;
			live = null;
			if (pts.length >= 2) onchange([...annots, { id: crypto.randomUUID(), page, kind: 'ink', color, width: inkWidth, paths: [pts] }]);
			else draw(page);
		}
		drag = null;
	}

	function dbl(e: MouseEvent) {
		if (readonly) return;
		const id = (e.target as Element).closest<HTMLElement>('[data-id]')?.dataset.id;
		const a = annots.find((z) => z.id === id);
		if (a?.kind === 'note') oneditnote(a);
		else if (a?.kind === 'text') {
			const b = annotBox(a);
			startTyping(a.page, { x: b.x1, y: b.y2 }, a.rot ?? 0, a);
		}
	}

	// ---------- Free text, typed in place ----------

	async function startTyping(page: number, at: Pt, rot: number, existing?: TextAnnot) {
		const vp = pageView(page)?.viewport;
		const el = layer(page);
		if (!vp || !el) return;
		// For an existing text, its view top-left corner; for a new one, where the user clicked.
		let anchor = at;
		if (existing) {
			const b = annotBox(existing);
			const corners = [
				{ x: b.x1, y: b.y1 },
				{ x: b.x1, y: b.y2 },
				{ x: b.x2, y: b.y1 },
				{ x: b.x2, y: b.y2 }
			].map((p) => ({ p, v: toView(vp, p) }));
			anchor = corners.reduce((m, c) => (c.v.x + c.v.y < m.v.x + m.v.y ? c : m)).p;
		}
		typing = { page, id: existing?.id ?? null, at: anchor, rot, text: existing?.text ?? '', size: existing?.size ?? textSize, color: existing?.color ?? textColor };
		await tick();
		const v = toView(vp, anchor);
		const ta = document.createElement('textarea');
		ta.className = 'mai-typing';
		ta.value = typing.text;
		Object.assign(ta.style, { left: `${v.x}px`, top: `${v.y}px`, fontSize: `${typing.size * vp.scale}px`, color: typing.color });
		const fit = () => {
			ta.style.height = 'auto';
			ta.style.width = 'auto';
			ta.style.height = `${ta.scrollHeight}px`;
			ta.style.width = `${Math.max(40, ta.scrollWidth + 4)}px`;
		};
		ta.addEventListener('input', fit);
		ta.addEventListener('keydown', (e) => {
			e.stopPropagation();
			if (e.key === 'Escape') (e.preventDefault(), endTyping(false));
			else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) (e.preventDefault(), endTyping(true));
		});
		ta.addEventListener('blur', () => endTyping(true));
		el.querySelector('.mai-typing')?.remove();
		el.appendChild(ta);
		typingEl = ta;
		fit();
		ta.focus();
	}

	function endTyping(save: boolean) {
		const t = typing;
		const ta = typingEl;
		if (!t || !ta) return;
		typing = null;
		typingEl = undefined;
		const text = ta.value.replace(/\s+$/, '');
		const vp = pageView(t.page)?.viewport;
		const rect = ta.getBoundingClientRect();
		const lr = layer(t.page)?.getBoundingClientRect();
		ta.remove();
		if (!save || !vp || !lr) return redrawAll();
		const others = annots.filter((a) => a.id !== t.id);
		if (!text.trim()) return onchange(others);
		// Box in view coordinates → PDF space (two opposite corners).
		const p1 = toPdf(vp, rect.left - lr.left, rect.top - lr.top);
		const p2 = toPdf(vp, rect.right - lr.left, rect.bottom - lr.top);
		const a: TextAnnot = { id: t.id ?? crypto.randomUUID(), page: t.page, kind: 'text', color: t.color, size: t.size, text, rot: t.rot, x1: Math.min(p1.x, p2.x), y1: Math.min(p1.y, p2.y), x2: Math.max(p1.x, p2.x), y2: Math.max(p1.y, p2.y) };
		onchange(t.id ? annots.map((x) => (x.id === t.id ? a : x)) : [...annots, a]);
		selected = a.id;
	}

	/** Highlight tool: the text selected in the text layer becomes a highlight (one quad per line box). */
	function onSelectionEnd() {
		if (readonly || tool !== 'highlight') return;
		const sel = window.getSelection();
		if (!sel || sel.isCollapsed || !sel.rangeCount) return;
		const rects = [...sel.getRangeAt(0).getClientRects()].filter((r) => r.width > 1 && r.height > 1);
		const text = sel.toString().trim();
		const byPage = new Map<number, Quad[]>();
		for (const r of rects) {
			const el = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)?.closest<HTMLElement>('.page');
			const n = Number(el?.dataset.pageNumber);
			const pv = n ? pageView(n) : undefined;
			const lay = n ? layer(n) : null;
			if (!pv || !lay) continue;
			// Relative to our layer (the page's content box): the page div has a border.
			const pr = lay.getBoundingClientRect();
			const vp = pv.viewport;
			const x1 = r.left - pr.left;
			const y1 = r.top - pr.top;
			const x2 = x1 + r.width;
			const y2 = y1 + r.height;
			const q: Quad = [toPdf(vp, x1, y1), toPdf(vp, x2, y1), toPdf(vp, x2, y2), toPdf(vp, x1, y2)];
			byPage.set(n, [...(byPage.get(n) ?? []), q]);
		}
		if (!byPage.size) return;
		const added: PdfAnnot[] = [...byPage].map(([page, quads]) => ({ id: crypto.randomUUID(), page, kind: 'highlight', color, quads: mergeLines(quads), text }));
		sel.removeAllRanges();
		onchange([...annots, ...added]);
	}

	/** Joins boxes on the same line (text layers split words into spans). */
	function mergeLines(qs: Quad[]): Quad[] {
		const boxes = qs.map((q) => ({ x1: Math.min(...q.map((p) => p.x)), x2: Math.max(...q.map((p) => p.x)), y1: Math.min(...q.map((p) => p.y)), y2: Math.max(...q.map((p) => p.y)) })).sort((a, b) => b.y2 - a.y2 || a.x1 - b.x1);
		const out: typeof boxes = [];
		for (const b of boxes) {
			const last = out[out.length - 1];
			const h = b.y2 - b.y1;
			if (last && Math.abs(last.y1 - b.y1) < h * 0.5 && Math.abs(last.y2 - b.y2) < h * 0.5 && b.x1 <= last.x2 + h) {
				last.x1 = Math.min(last.x1, b.x1);
				last.x2 = Math.max(last.x2, b.x2);
				last.y1 = Math.min(last.y1, b.y1);
				last.y2 = Math.max(last.y2, b.y2);
			} else out.push({ ...b });
		}
		return out.map((b) => [{ x: b.x1, y: b.y2 }, { x: b.x2, y: b.y2 }, { x: b.x2, y: b.y1 }, { x: b.x1, y: b.y1 }]);
	}
</script>

<div bind:this={container} class="pdf-container absolute inset-0 overflow-auto bg-bg" data-tool={tool} onpointerup={onSelectionEnd} role="document">
	<div bind:this={viewerEl} class="pdfViewer"></div>
</div>

<style>
	.pdf-container :global(.page) {
		position: relative;
	}
	.pdf-container :global(.mai-annots) {
		position: absolute;
		inset: 0;
		z-index: 5;
	}
	.pdf-container[data-tool='draw'] :global(.mai-annots),
	.pdf-container[data-tool='note'] :global(.mai-annots),
	.pdf-container[data-tool='place'] :global(.mai-annots) {
		cursor: crosshair;
	}
	.pdf-container[data-tool='text'] :global(.mai-annots) {
		cursor: text;
	}
	.pdf-container[data-tool='erase'] :global(.mai-annots) {
		cursor:
			url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='20' height='20'%3E%3Ccircle cx='10' cy='10' r='8' fill='white' stroke='black'/%3E%3C/svg%3E")
				10 10,
			cell;
	}
	.pdf-container :global(.mai-annots-svg) {
		position: absolute;
		inset: 0;
		overflow: visible;
	}
	.pdf-container :global(.mai-hl) {
		mix-blend-mode: multiply;
		opacity: 0.4;
	}
	.pdf-container :global(.mai-speak) {
		fill: rgb(59 91 219 / 0.16);
		stroke: rgb(59 91 219 / 0.6);
		stroke-width: 1.5;
	}
	.pdf-container :global(.mai-note),
	.pdf-container :global(.mai-text) {
		position: absolute;
		overflow: hidden;
		font-family: Helvetica, Arial, sans-serif;
		line-height: 1.25;
		white-space: pre-wrap;
		word-break: break-word;
	}
	.pdf-container :global(.mai-note) {
		border: 1px solid;
		border-radius: 2px;
		background: #fffbd8;
		color: #1a1a1f;
	}
	.pdf-container :global(.mai-text) {
		overflow: visible;
	}
	.pdf-container :global(.mai-typing) {
		position: absolute;
		z-index: 6;
		min-width: 40px;
		resize: none;
		overflow: hidden;
		border: 1px dashed #3b5bdb;
		background: rgb(255 255 255 / 0.6);
		padding: 0;
		font-family: Helvetica, Arial, sans-serif;
		line-height: 1.25;
		white-space: pre;
		outline: none;
	}
	.pdf-container :global(.mai-image) {
		position: absolute;
		object-fit: fill;
	}
	.pdf-container :global(.mai-sel.mai-note),
	.pdf-container :global(.mai-sel.mai-text),
	.pdf-container :global(.mai-sel.mai-image) {
		outline: 2px solid #3b5bdb;
		outline-offset: 2px;
	}
	.pdf-container :global(.mai-sel-box) {
		fill: none;
		stroke: #3b5bdb;
		stroke-width: 1.5;
		stroke-dasharray: 4 3;
	}
	.pdf-container[data-tool='select'] :global(.mai-annot) {
		cursor: move;
	}
</style>
