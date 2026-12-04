// Groups (block G), pure. Members share `group` (one level: grouping groups flattens them into the new one).
// A group is stored flat in z-order; grouping makes its members contiguous at the topmost member's place.
import { lineEnds, lineFromEnds, isConnector, type Pt } from './connectors.ts';
import { union, type Rect } from './geometry.ts';
import { uid, type El } from './model.ts';
import { scaleTable } from './table.ts';

/** Ids plus every other member of their groups, in z-order. */
export function expandGroups(els: El[], ids: readonly string[]): string[] {
	const set = new Set(ids);
	const groups = new Set(els.filter((e) => set.has(e.id) && e.group).map((e) => e.group!));
	return els.filter((e) => set.has(e.id) || (e.group && groups.has(e.group))).map((e) => e.id);
}

/** The group whose members are exactly `ids` (at least 2), or null. */
export function selectedGroup(els: El[], ids: readonly string[]): string | null {
	if (ids.length < 2) return null;
	const set = new Set(ids);
	const first = els.find((e) => e.id === ids[0])?.group;
	if (!first) return null;
	const members = els.filter((e) => e.group === first);
	return members.length === set.size && members.every((e) => set.has(e.id)) ? first : null;
}

export function canGroup(els: El[], ids: readonly string[]): boolean {
	const all = expandGroups(els, ids);
	return all.length >= 2 && !selectedGroup(els, all);
}

export function canUngroup(els: El[], ids: readonly string[]): boolean {
	const set = new Set(ids);
	return els.some((e) => set.has(e.id) && e.group);
}

/** Groups the elements (and the rest of any group they belong to). Null when fewer than 2. */
export function groupEls(els: El[], ids: readonly string[]): { elements: El[]; group: string; ids: string[] } | null {
	const all = new Set(expandGroups(els, ids).filter((id) => !els.find((e) => e.id === id)?.locked));
	if (all.size < 2) return null;
	const group = uid();
	const members = els.filter((e) => all.has(e.id)).map((e) => ({ ...e, group }) as El);
	const top = Math.max(...els.map((e, i) => (all.has(e.id) ? i : -1)));
	const out: El[] = [];
	els.forEach((e, i) => {
		if (!all.has(e.id)) out.push(e);
		if (i === top) out.push(...members);
	});
	return { elements: out, group, ids: members.map((e) => e.id) };
}

/** Removes the groups that the given elements belong to. */
export function ungroupEls(els: El[], ids: readonly string[]): El[] {
	const set = new Set(ids);
	const groups = new Set(els.filter((e) => set.has(e.id) && e.group).map((e) => e.group!));
	return els.map((e) => {
		if (!e.group || !groups.has(e.group)) return e;
		const n = { ...e };
		delete n.group;
		return n;
	});
}

/** New group ids for copies (members of the same group stay together, apart from the originals). */
export function regroupCopies(els: El[]): El[] {
	const map = new Map<string, string>();
	return els.map((e) => {
		if (!e.group) return e;
		if (!map.has(e.group)) map.set(e.group, uid());
		return { ...e, group: map.get(e.group) } as El;
	});
}

/** Scales elements from box `from` to box `to` (positions and sizes; text sizes stay). */
export function scaleEls(els: El[], from: Rect, to: Rect): El[] {
	const kx = to.w / Math.max(1, from.w);
	const ky = to.h / Math.max(1, from.h);
	const r = (v: number) => Math.round(v * 100) / 100;
	return els.map((e) => {
		const box = { x: r(to.x + (e.x - from.x) * kx), y: r(to.y + (e.y - from.y) * ky), w: r(Math.max(isConnector(e) ? 0 : 1, e.w * kx)), h: r(Math.max(isConnector(e) ? 0 : 1, e.h * ky)) };
		if (e.kind === 'table') return { ...scaleTable(e, box.w, box.h), x: box.x, y: box.y };
		return { ...e, ...box } as El;
	});
}

const rotPt = (p: Pt, c: Pt, th: number): Pt => ({ x: c.x + (p.x - c.x) * Math.cos(th) - (p.y - c.y) * Math.sin(th), y: c.y + (p.x - c.x) * Math.sin(th) + (p.y - c.y) * Math.cos(th) });

/** Rotates elements by `deg` around `center` (each center orbits; lines rotate their end points). */
export function rotateEls(els: El[], center: Pt, deg: number): El[] {
	const th = (deg * Math.PI) / 180;
	const r = (v: number) => Math.round(v * 100) / 100;
	return els.map((e) => {
		if (isConnector(e) && !e.rot) {
			const { a, b } = lineEnds(e);
			return { ...e, ...lineFromEnds(rotPt(a, center, th), rotPt(b, center, th)) } as El;
		}
		const c = rotPt({ x: e.x + e.w / 2, y: e.y + e.h / 2 }, center, th);
		return { ...e, x: r(c.x - e.w / 2), y: r(c.y - e.h / 2), rot: Math.round((((e.rot + deg) % 360) + 360) % 360) } as El;
	});
}

/** Bounding box of elements (unrotated boxes). */
export const boxOf = (els: El[]): Rect => union(els);

/** Copies of elements moved by `offset`: new ids, new group ids, connector ends re-glued among the copies (others unglued). */
export function cloneEls(els: El[], offset: number): El[] {
	const ids = new Map(els.map((e) => [e.id, uid()]));
	return regroupCopies(els).map((e) => {
		const c = { ...structuredClone(e), id: ids.get(e.id)!, ph: undefined, x: e.x + offset, y: e.y + offset } as El;
		if (c.kind === 'shape' && c.conn) {
			const conn: NonNullable<typeof c.conn> = {};
			for (const k of ['a', 'b'] as const) {
				const att = c.conn[k];
				if (att && ids.has(att.el)) conn[k] = { el: ids.get(att.el)!, site: att.site };
			}
			if (conn.a || conn.b) c.conn = conn;
			else delete c.conn;
		}
		return c;
	});
}
