// Presentations block F: visual crop math, picture adjustments and sections (model + .pptx round trip).
import { describe, expect, test } from 'bun:test';
import { strFromU8, unzipSync } from 'fflate';
import { cropDrag, fullRect, imageAdjustCss, resetCrop } from '../src/lib/slides/crop.ts';
import { readPptx } from '../src/lib/slides/io/pptx-read.ts';
import { sectionsXml, writePptx } from '../src/lib/slides/io/pptx-write.ts';
import type { ImageEl, Slide } from '../src/lib/slides/model.ts';
import { moveSectionBefore, moveSlideBefore, sectionsOf } from '../src/lib/slides/sections.ts';
import { checkPackage } from './pptx-check.ts';
import { deck, PNG } from './slides-fixture.ts';

const img = (p: Partial<ImageEl> = {}): ImageEl => ({ id: 'i', kind: 'image', blobId: 'b', x: 100, y: 100, w: 400, h: 200, rot: 0, ...p });

function store() {
	let n = 0;
	return { putBlob: async () => `b${++n}` };
}

describe('crop', () => {
	test('dragging edges trims the picture and keeps it in place', () => {
		const a = cropDrag(img(), 'w', 100, 0);
		expect(a).toEqual({ x: 200, y: 100, w: 300, h: 200, crop: { l: 0.25, t: 0, r: 0, b: 0 } });
		const b = cropDrag({ ...img(), ...a }, 'se', -100, -50);
		expect(b.w).toBe(200);
		expect(b.h).toBe(150);
		expect(b.crop).toEqual({ l: 0.25, t: 0, r: 0.25, b: 0.25 });
		// The whole picture did not move: same full rect in slide coordinates.
		const f0 = fullRect(img());
		const f2 = fullRect({ ...img(), ...b });
		expect(b.x + f2.x).toBeCloseTo(100 + f0.x);
		expect(f2.w).toBeCloseTo(400);
	});
	test('edges cannot leave the picture nor collapse', () => {
		expect(cropDrag(img(), 'w', -50, 0)).toEqual({ x: 100, y: 100, w: 400, h: 200, crop: undefined });
		const c = cropDrag(img(), 'e', -1000, 0);
		expect(c.w).toBe(8);
		// Dragging back out restores up to the picture's edge.
		const d = cropDrag({ ...img(), ...cropDrag(img(), 'n', 0, 50) }, 'n', 0, -500);
		expect(d.crop).toBeUndefined();
		expect(d.h).toBe(200);
	});
	test('rotated element: the center moves along the rotated axis', () => {
		const r = cropDrag(img({ rot: 90 }), 'e', -100, 0);
		// Width shrinks by 100; in a 90° rotation the local x axis points down the slide.
		expect(r.w).toBe(300);
		expect(r.x + r.w / 2).toBeCloseTo(300);
		expect(r.y + r.h / 2).toBeCloseTo(150);
	});
	test('reset crop grows back to the whole picture', () => {
		const a = { ...img(), ...cropDrag(img(), 'nw', 100, 50) };
		expect(resetCrop(a)).toEqual({ x: 100, y: 100, w: 400, h: 200, crop: undefined });
	});
	test('adjustment CSS', () => {
		expect(imageAdjustCss({})).toBe('');
		expect(imageAdjustCss({ brightness: 0.2, contrast: -0.3, transparency: 0.5 })).toBe('filter:brightness(1.2) contrast(0.7);opacity:0.5;');
	});
});

describe('sections model', () => {
	const sl = (id: string, section?: string): Slide => ({ id, layout: 'blank', notes: '', elements: [], ...(section !== undefined ? { section } : {}) });
	const view = (s: Slide[]) => s.map((x) => (x.section !== undefined ? `[${x.section}]${x.id}` : x.id)).join(' ');
	const base = () => [sl('a'), sl('b', 'S1'), sl('c'), sl('d', 'S2'), sl('e')];

	test('sectionsOf groups slides; leading slides have no section', () => {
		expect(sectionsOf(base())).toEqual([
			{ name: null, start: 0, end: 0 },
			{ name: 'S1', start: 1, end: 2 },
			{ name: 'S2', start: 3, end: 4 },
		]);
	});
	test('moving a slide keeps section breaks in place', () => {
		// b starts S1: moving it to the end hands the break to c.
		expect(view(moveSlideBefore(base(), 1, 5).slides)).toBe('a [S1]c [S2]d e b');
		expect(moveSlideBefore(base(), 1, 5).index).toBe(4);
		// Dropping e before d puts it at the end of S1.
		expect(view(moveSlideBefore(base(), 4, 3).slides)).toBe('a [S1]b c e [S2]d');
		// No-op positions return the same array.
		const s = base();
		expect(moveSlideBefore(s, 2, 3).slides).toBe(s);
	});
	test('dropping on a section header makes the slide its first one', () => {
		expect(view(moveSlideBefore(base(), 4, 3, true).slides)).toBe('a [S1]b c [S2]e d');
		// Last slide of S1 into S2, adjacent.
		expect(view(moveSlideBefore(base(), 2, 3, true).slides)).toBe('a [S1]b [S2]c d e');
		expect(view(moveSlideBefore(base(), 0, 3, true).slides)).toBe('[S1]b c [S2]a d e');
	});
	test('moving whole sections', () => {
		expect(view(moveSectionBefore(base(), 3, 1))).toBe('a [S2]d e [S1]b c');
		expect(view(moveSectionBefore(base(), 1, 5))).toBe('a [S2]d e [S1]b c');
		const s = base();
		expect(moveSectionBefore(s, 1, 2)).toBe(s);
	});
});

describe('sections and adjustments in .pptx', () => {
	test('sectionsXml groups slides; slides before the first section go to a default one', () => {
		const c = deck();
		expect(sectionsXml(c)).toBe('');
		c.slides[2].section = 'Resultados & cifras';
		const x = sectionsXml(c, 'es');
		expect(x).toContain('<p14:section name="Sección predeterminada"');
		expect(x).toContain('name="Resultados &amp; cifras"');
		expect(x.match(/<p14:sldId /g)?.length).toBe(c.slides.length);
	});

	test('round trip keeps sections, crop and picture adjustments', async () => {
		const c = deck();
		c.slides[0].section = 'Intro';
		c.slides[2].section = 'Cierre';
		c.slides[1].elements.push(img({ id: 'pic', crop: { l: 0.1, t: 0, r: 0.2, b: 0.05 }, transparency: 0.4, brightness: 0.25, contrast: -0.15 }));
		const bytes = await writePptx(c, async () => ({ data: PNG, extension: 'png' }), { lang: 'es' });
		const files = unzipSync(bytes);
		checkPackage(files);
		const slideXml = Object.entries(files).find(([k, v]) => /slides\/slide\d+\.xml$/.test(k) && strFromU8(v).includes('alphaModFix'))?.[1];
		expect(strFromU8(slideXml!)).toContain('<a:alphaModFix amt="60000"/><a:lum bright="25000" contrast="-15000"/>');
		const { content } = await readPptx(bytes, { putBlob: store().putBlob });
		expect(content.slides.map((s) => s.section)).toEqual(['Intro', undefined, 'Cierre', undefined]);
		const pic = content.slides[1].elements.find((e) => e.kind === 'image') as ImageEl;
		expect(pic.crop).toEqual({ l: 0.1, t: 0, r: 0.2, b: 0.05 });
		expect(pic.transparency).toBeCloseTo(0.4);
		expect(pic.brightness).toBeCloseTo(0.25);
		expect(pic.contrast).toBeCloseTo(-0.15);
	});
});
