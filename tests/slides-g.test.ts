// Presentations block G: groups and connectors (pure logic + .pptx round trip).
import { describe, expect, test } from 'bun:test';
import { strFromU8, unzipSync } from 'fflate';
import { lineEnds, lineFromEnds, nearestSite, routeConnectors, sites } from '../src/lib/slides/connectors.ts';
import { canGroup, canUngroup, cloneEls, expandGroups, groupEls, rotateEls, scaleEls, selectedGroup, ungroupEls } from '../src/lib/slides/groups.ts';
import { readPptx } from '../src/lib/slides/io/pptx-read.ts';
import { writePptx } from '../src/lib/slides/io/pptx-write.ts';
import type { El, ShapeEl } from '../src/lib/slides/model.ts';
import { checkPackage } from './pptx-check.ts';
import { deck, PNG } from './slides-fixture.ts';

const box = (id: string, x: number, y: number, w = 100, h = 50, p: Partial<ShapeEl> = {}): ShapeEl => ({ id, kind: 'shape', geom: 'rect', x, y, w, h, rot: 0, fill: { type: 'solid', color: 'accent1' }, line: null, textStyle: { font: 'minor', size: 18, color: 'lt1' }, inset: 6, anchor: 'middle', ...p });
const line = (id: string, a: { x: number; y: number }, b: { x: number; y: number }, conn?: ShapeEl['conn']): ShapeEl => ({ ...box(id, 0, 0), geom: 'line', fill: { type: 'none' }, line: { color: 'dk1', width: 2, end: 'arrow' }, ...lineFromEnds(a, b), ...(conn ? { conn } : {}) });

describe('groups', () => {
	const els = (): El[] => [box('a', 0, 0), box('b', 200, 0), box('c', 400, 0), box('d', 0, 200)];

	test('grouping makes members contiguous at the topmost one and expands selections', () => {
		const r = groupEls(els(), ['a', 'c'])!;
		expect(r.elements.map((e) => e.id)).toEqual(['b', 'a', 'c', 'd']);
		expect(r.elements.filter((e) => e.group === r.group).length).toBe(2);
		expect(expandGroups(r.elements, ['c'])).toEqual(['a', 'c']);
		expect(selectedGroup(r.elements, ['a', 'c'])).toBe(r.group);
		expect(selectedGroup(r.elements, ['a'])).toBeNull();
		expect(canGroup(r.elements, ['a', 'c'])).toBe(false);
		expect(canGroup(r.elements, ['a', 'd'])).toBe(true);
		// Grouping a group with another element flattens into one group.
		const r2 = groupEls(r.elements, ['a', 'd'])!;
		expect(r2.ids.sort()).toEqual(['a', 'c', 'd']);
		expect(new Set(r2.elements.filter((e) => e.group).map((e) => e.group)).size).toBe(1);
		expect(groupEls(els(), ['a'])).toBeNull();
	});

	test('ungroup removes the whole group of any member', () => {
		const r = groupEls(els(), ['a', 'b', 'c'])!;
		expect(canUngroup(r.elements, ['b'])).toBe(true);
		const u = ungroupEls(r.elements, ['b']);
		expect(u.some((e) => e.group)).toBe(false);
		expect(canUngroup(u, ['b'])).toBe(false);
	});

	test('scale and rotate a group', () => {
		const s = scaleEls([box('a', 0, 0), box('b', 100, 50)], { x: 0, y: 0, w: 200, h: 100 }, { x: 10, y: 10, w: 400, h: 50 });
		expect(s.map((e) => [e.x, e.y, e.w, e.h])).toEqual([[10, 10, 200, 25], [210, 35, 200, 25]]);
		const r = rotateEls([box('a', 0, 0, 100, 100), line('l', { x: 100, y: 50 }, { x: 200, y: 50 })], { x: 100, y: 50 }, 90);
		expect(r[0]).toMatchObject({ x: 50, y: -50, rot: 90 });
		// Lines rotate their end points instead of getting a rotation.
		const e = lineEnds(r[1] as ShapeEl);
		expect(r[1].rot).toBe(0);
		expect(e.a).toEqual({ x: 100, y: 50 });
		expect(e.b.x).toBeCloseTo(100);
		expect(e.b.y).toBeCloseTo(150);
	});

	test('copies get new ids and group ids; connectors stay glued only among the copies', () => {
		const g = 'g1';
		const src: El[] = [box('a', 0, 0, 100, 50, { group: g }), box('b', 300, 0, 100, 50, { group: g }), line('l', { x: 100, y: 25 }, { x: 300, y: 25 }, { a: { el: 'a', site: 3 }, b: { el: 'z', site: 1 } })];
		const c = cloneEls(src, 16);
		expect(c.every((e, i) => e.id !== src[i].id)).toBe(true);
		expect(c[0].group).toBe(c[1].group);
		expect(c[0].group).not.toBe(g);
		expect((c[2] as ShapeEl).conn).toEqual({ a: { el: c[0].id, site: 3 } });
		expect(c[0].x).toBe(16);
	});
});

describe('connectors', () => {
	test('sites follow rotation; line ends ↔ box with flips', () => {
		expect(sites(box('a', 0, 0, 100, 50))).toEqual([{ x: 50, y: 0 }, { x: 0, y: 25 }, { x: 50, y: 50 }, { x: 100, y: 25 }]);
		const r = sites({ x: 0, y: 0, w: 100, h: 50, rot: 90 });
		expect(r[0].x).toBeCloseTo(75);
		expect(r[0].y).toBeCloseTo(25);
		const l = lineFromEnds({ x: 300, y: 10 }, { x: 100, y: 90 });
		expect(l).toMatchObject({ x: 100, y: 10, w: 200, h: 80, flipH: true });
		expect(lineEnds(l)).toEqual({ a: { x: 300, y: 10 }, b: { x: 100, y: 90 } });
	});

	test('nearest site within tolerance, lines skipped', () => {
		const els: El[] = [box('a', 0, 0), line('l', { x: 0, y: 0 }, { x: 10, y: 10 })];
		expect(nearestSite(els, { x: 97, y: 27 }, 10)).toEqual({ el: 'a', site: 3, pt: { x: 100, y: 25 } });
		expect(nearestSite(els, { x: 70, y: 70 }, 10)).toBeNull();
		expect(nearestSite(els, { x: 97, y: 27 }, 10, 'a')).toBeNull();
	});

	test('glued ends follow moved shapes; moving the line itself unglues; deleted targets unglue', () => {
		const a = box('a', 0, 0);
		const b = box('b', 300, 100);
		const l = line('l', { x: 100, y: 25 }, { x: 300, y: 125 }, { a: { el: 'a', site: 3 }, b: { el: 'b', site: 1 } });
		const moved = routeConnectors([a, { ...b, y: 300 }, l], new Set(['b']));
		const ml = moved[2] as ShapeEl;
		expect(lineEnds(ml)).toEqual({ a: { x: 100, y: 25 }, b: { x: 300, y: 325 } });
		expect(ml.conn).toEqual(l.conn);
		// Nothing glued changed: same array back.
		const same = [a, b, l];
		expect(routeConnectors(same, new Set(['x']))).toBe(same);
		// Line dragged away: both ends leave their sites.
		const dragged = routeConnectors([a, b, { ...l, x: l.x + 40 }], new Set(['l']));
		expect((dragged[2] as ShapeEl).conn).toBeUndefined();
		// Line and shapes moved together (group move): stays glued.
		const all = routeConnectors([{ ...a, x: 50 }, { ...b, x: 350 }, { ...l, x: l.x + 50 }], new Set(['a', 'b', 'l']));
		expect((all[2] as ShapeEl).conn).toEqual(l.conn);
		// Target deleted.
		const del = routeConnectors([a, l], new Set());
		expect((del[1] as ShapeEl).conn).toEqual({ a: { el: 'a', site: 3 } });
	});
});

describe('groups and connectors in .pptx', () => {
	test('round trip: p:grpSp, glued p:cxnSp, arrowheads, elbow geometry', async () => {
		const c = deck();
		const s = c.slides[3];
		s.elements.push(
			box('g1', 100, 400, 100, 50, { group: 'G' }),
			box('g2', 250, 400, 100, 50, { group: 'G' }),
			box('t', 700, 500),
			{ ...line('cx', { x: 350, y: 425 }, { x: 700, y: 525 }, { a: { el: 'g2', site: 3 }, b: { el: 't', site: 1 } }), geom: 'bentConnector3', line: { color: 'dk1', width: 2, start: 'arrow', end: 'arrow' } }
		);
		const bytes = await writePptx(c, async () => ({ data: PNG, extension: 'png' }), { lang: 'es' });
		const files = unzipSync(bytes);
		checkPackage(files);
		const xml = strFromU8(files['ppt/slides/slide4.xml']);
		expect(xml.match(/<p:grpSp>/g)?.length).toBe(1);
		expect(xml).toMatch(/<a:stCxn id="\d+" idx="3"\/><a:endCxn id="\d+" idx="1"\/>/);
		expect(xml).toContain('<a:headEnd type="triangle"/><a:tailEnd type="triangle"/>');
		expect(xml).toContain('prst="bentConnector3"');
		const { content } = await readPptx(bytes, { putBlob: async () => 'b' });
		const els = content.slides[3].elements;
		const [g1, g2] = ['g1', 'g2'].map((n) => els.find((e) => e.kind === 'shape' && e.x === (n === 'g1' ? 100 : 250) && e.y === 400)!);
		expect(g1.group).toBeTruthy();
		expect(g1.group).toBe(g2.group);
		expect(els.filter((e) => e.group).length).toBe(2);
		const cx = els.find((e) => e.kind === 'shape' && e.geom === 'bentConnector3') as ShapeEl;
		const t = els.find((e) => e.kind === 'shape' && e.x === 700 && e.y === 500)!;
		expect(cx.conn).toEqual({ a: { el: g2.id, site: 3 }, b: { el: t.id, site: 1 } });
		expect(cx.line).toMatchObject({ start: 'arrow', end: 'arrow' });
		expect(lineEnds(cx)).toEqual({ a: { x: 350, y: 425 }, b: { x: 700, y: 525 } });
	});
});
