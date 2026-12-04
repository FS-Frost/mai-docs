// Connectors (block G), pure. A connector is a line-like shape whose ends may be glued to connection sites of
// other elements (4 per element: top, left, bottom, right — PowerPoint's rectangle sites, rotated with the
// element). Line ends come from the box and the flips: first point = the corner picked by flipH/flipV.
import type { El, ShapeEl } from './model.ts';
import { LINE_GEOMS } from './model.ts';

export type Pt = { x: number; y: number };

export const isConnector = (e: El): e is ShapeEl => e.kind === 'shape' && LINE_GEOMS.has(e.geom);

/** Connection sites of an element in slide coordinates: 0 top, 1 left, 2 bottom, 3 right. */
export function sites(e: Pick<El, 'x' | 'y' | 'w' | 'h' | 'rot'>): Pt[] {
	const cx = e.x + e.w / 2;
	const cy = e.y + e.h / 2;
	const th = ((e.rot || 0) * Math.PI) / 180;
	const c = Math.cos(th);
	const s = Math.sin(th);
	const local: Pt[] = [
		{ x: 0, y: -e.h / 2 },
		{ x: -e.w / 2, y: 0 },
		{ x: 0, y: e.h / 2 },
		{ x: e.w / 2, y: 0 }
	];
	return local.map((p) => ({ x: cx + p.x * c - p.y * s, y: cy + p.x * s + p.y * c }));
}

/** First (a) and last (b) point of a line-like shape. */
export function lineEnds(e: Pick<ShapeEl, 'x' | 'y' | 'w' | 'h' | 'flipH' | 'flipV'>): { a: Pt; b: Pt } {
	const x1 = e.flipH ? e.x + e.w : e.x;
	const x2 = e.flipH ? e.x : e.x + e.w;
	const y1 = e.flipV ? e.y + e.h : e.y;
	const y2 = e.flipV ? e.y : e.y + e.h;
	return { a: { x: x1, y: y1 }, b: { x: x2, y: y2 } };
}

/** Box + flips of a line from its two points (no rotation). */
export function lineFromEnds(a: Pt, b: Pt): Pick<ShapeEl, 'x' | 'y' | 'w' | 'h' | 'rot' | 'flipH' | 'flipV'> {
	const r = (v: number) => Math.round(v * 100) / 100;
	return { x: r(Math.min(a.x, b.x)), y: r(Math.min(a.y, b.y)), w: r(Math.abs(b.x - a.x)), h: r(Math.abs(b.y - a.y)), rot: 0, flipH: b.x < a.x || undefined, flipV: b.y < a.y || undefined };
}

/** Nearest connection site within `tol` of p among `els` (lines and `exclude` skipped). */
export function nearestSite(els: El[], p: Pt, tol: number, exclude?: string): { el: string; site: number; pt: Pt } | null {
	let best: { el: string; site: number; pt: Pt } | null = null;
	let bd = tol;
	for (const e of els) {
		if (e.id === exclude || e.locked || isConnector(e)) continue;
		sites(e).forEach((pt, site) => {
			const d = Math.hypot(pt.x - p.x, pt.y - p.y);
			if (d <= bd) {
				bd = d;
				best = { el: e.id, site, pt };
			}
		});
	}
	return best;
}

/** Topmost non-line element under p (for showing its sites while dragging a connector end). */
export function elementAt(els: El[], p: Pt, exclude?: string, pad = 0): El | undefined {
	return [...els].reverse().find((e) => e.id !== exclude && !e.locked && !isConnector(e) && p.x >= e.x - pad && p.x <= e.x + e.w + pad && p.y >= e.y - pad && p.y <= e.y + e.h + pad);
}

const TOL = 3;

/**
 * Keeps connectors glued after `changed` elements moved:
 * - an end glued to a changed element follows its site;
 * - an end of a changed connector that no longer sits on its site is unglued (the user moved the line);
 * - ends glued to elements that no longer exist are unglued.
 * Returns the same array when nothing changed.
 */
export function routeConnectors(els: El[], changed: ReadonlySet<string>): El[] {
	if (!els.some((e) => e.kind === 'shape' && e.conn)) return els;
	const byId = new Map(els.map((e) => [e.id, e]));
	let touched = false;
	const out = els.map((e) => {
		if (e.kind !== 'shape' || !e.conn) return e;
		const ends = lineEnds(e);
		const conn = { ...e.conn };
		let moved = false;
		let dirty = false;
		for (const k of ['a', 'b'] as const) {
			const att = conn[k];
			if (!att) continue;
			const target = byId.get(att.el);
			if (!target) {
				delete conn[k];
				dirty = true;
				continue;
			}
			const site = sites(target)[att.site] ?? sites(target)[0];
			if (changed.has(e.id)) {
				if (Math.hypot(site.x - ends[k].x, site.y - ends[k].y) > TOL) {
					delete conn[k];
					dirty = true;
				}
			} else if (changed.has(target.id) && (Math.abs(site.x - ends[k].x) > 0.01 || Math.abs(site.y - ends[k].y) > 0.01)) {
				ends[k] = site;
				moved = true;
			}
		}
		if (!moved && !dirty) return e;
		touched = true;
		const next: ShapeEl = { ...e, ...(moved ? lineFromEnds(ends.a, ends.b) : {}), conn };
		if (!conn.a && !conn.b) delete next.conn;
		if (!next.flipH) delete next.flipH;
		if (!next.flipV) delete next.flipV;
		return next;
	});
	return touched ? out : els;
}
