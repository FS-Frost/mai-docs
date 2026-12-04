// Presentation editing aids (block E): grid/ruler math, paint format, find & replace, notes export.
import { describe, expect, test } from 'bun:test';
import { THEMES } from '../src/lib/slides/themes.ts';
import { newTable } from '../src/lib/slides/table.ts';
import { textDoc, textOf, type IconEl, type ImageEl, type ShapeEl, type SlidesContent } from '../src/lib/slides/model.ts';
import { applyStyle, GRID_STEP, notesText, pickStyle, rulerTicks, snapGrid } from '../src/lib/slides/tools.ts';
import { findInDeck, findRegex, replaceInDeck } from '../src/lib/slides/find.ts';

const shape = (id: string, text: string, extra: Partial<ShapeEl> = {}): ShapeEl => ({
	id,
	kind: 'shape',
	geom: 'rect',
	x: 0,
	y: 0,
	w: 100,
	h: 50,
	rot: 0,
	fill: { type: 'none' },
	line: null,
	textStyle: { font: 'minor', size: 20, color: 'dk1' },
	inset: 8,
	anchor: 'top',
	text: textDoc(text),
	...extra
});

function deck(): SlidesContent {
	const table = newTable(2, 2, 0, 0, 400);
	table.id = 't1';
	table.cells[1][1].text = textDoc('precio del café');
	return {
		v: 1,
		size: { w: 1280, h: 720 },
		theme: THEMES[0],
		slides: [
			{ id: 's1', layout: 'blank', notes: 'Saludar al público', elements: [shape('a', 'Café y té'), shape('b', 'Más CAFÉ, cafetería')] },
			{ id: 's2', layout: 'blank', notes: '', elements: [table, shape('c', 'café', { ph: 'title' }), shape('d', 'café', { locked: true })] }
		]
	};
}

describe('grid and rulers', () => {
	test('snap to grid', () => {
		expect(snapGrid(29)).toBe(20);
		expect(snapGrid(31)).toBe(40);
		expect(GRID_STEP).toBe(20);
	});
	test('ruler ticks: cm and inches, labels thinned when small', () => {
		const cm = rulerTicks(1280, 'cm', 1);
		expect(cm.filter((t) => t.major).length).toBe(Math.floor(1280 / (96 / 2.54)) + 1);
		expect(cm[0]).toEqual({ at: 0, major: true, label: '0' });
		expect(cm[2].label).toBe('1');
		const inch = rulerTicks(1280, 'in', 1);
		expect(inch.filter((t) => t.major).map((t) => t.label).slice(0, 3)).toEqual(['0', '1', '2']);
		expect(inch[8].at).toBe(96);
		const tiny = rulerTicks(1280, 'cm', 0.3);
		expect(tiny.filter((t) => t.label).length).toBeLessThan(cm.filter((t) => t.label).length);
	});
});

describe('paint format', () => {
	test('shape → shape copies fill, line, text style and text marks', () => {
		const src = shape('s', 'Hola', { fill: { type: 'solid', color: 'accent2' }, line: { color: '#ff0000', width: 3 }, shadow: { color: '#000000', alpha: 0.4, blur: 8, dist: 4, dir: 45 }, anchor: 'middle' });
		src.text = { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Hola', marks: [{ type: 'bold' }, { type: 'textStyle', attrs: { color: '#00ff00' } }] }] }] };
		const dst = shape('d', 'Uno\nDos');
		const out = applyStyle(dst, pickStyle(src)) as ShapeEl;
		expect(out.fill).toEqual({ type: 'solid', color: 'accent2' });
		expect(out.line).toEqual({ color: '#ff0000', width: 3 });
		expect(out.anchor).toBe('middle');
		expect(out.shadow?.blur).toBe(8);
		expect(textOf(out.text)).toBe('Uno\nDos');
		expect(out.text!.content![1].content![0].marks).toEqual([{ type: 'bold' }, { type: 'textStyle', attrs: { color: '#00ff00' } }]);
		expect(out.id).toBe('d');
		expect(out.x).toBe(0);
	});
	test('across kinds only shared properties move; no shadow removes it', () => {
		const img: ImageEl = { id: 'i', kind: 'image', blobId: 'b', x: 1, y: 2, w: 3, h: 4, rot: 0, shadow: { color: '#000000', alpha: 1, blur: 1, dist: 1, dir: 0 } };
		const out = applyStyle(img, pickStyle(shape('s', 'x', { fill: { type: 'solid', color: '#123456' } }))) as ImageEl;
		expect(out.shadow).toBeUndefined();
		expect('fill' in out).toBe(false);
		const icon: IconEl = { id: 'n', kind: 'icon', icon: 'star', nodes: [], color: 'accent1', stroke: 2, x: 0, y: 0, w: 10, h: 10, rot: 0 };
		expect((applyStyle(icon, pickStyle(shape('s', 'x', { fill: { type: 'solid', color: '#123456' } }))) as IconEl).color).toBe('#123456');
	});
});

describe('find and replace', () => {
	test('finds in shapes and table cells, case and whole word options, skips locked', () => {
		const c = deck();
		const all = findInDeck(c, 'café');
		expect(all.map((m) => `${m.slide}:${m.el}${m.cell ? `@${m.cell}` : ''}#${m.k}`)).toEqual(['0:a#0', '0:b#0', '1:t1@1,1#0', '1:c#0']);
		expect(findInDeck(c, 'café', { matchCase: true }).length).toBe(2);
		expect(findInDeck(c, 'caf', { wholeWord: true }).length).toBe(0);
		expect(findInDeck(c, 'caf').length).toBe(5); // "cafetería" too
		expect(findRegex('')).toBeNull();
		expect(findRegex('a.b')!.test('axb')).toBe(false);
	});
	test('replace one match, then all (one content, count)', () => {
		const c = deck();
		const m = findInDeck(c, 'café')[2];
		const one = replaceInDeck(c, 'café', 'té', {}, m);
		expect(one.n).toBe(1);
		const t = one.content.slides[1].elements[0];
		expect(t.kind === 'table' && textOf(t.cells[1][1].text)).toBe('precio del té');
		expect(c.slides[1].elements[0].kind === 'table' && textOf((c.slides[1].elements[0] as ReturnType<typeof newTable>).cells[1][1].text)).toBe('precio del café');
		const all = replaceInDeck(one.content, 'café', 'mate', { wholeWord: true });
		expect(all.n).toBe(3);
		expect(textOf((all.content.slides[0].elements[1] as ShapeEl).text)).toBe('Más mate, cafetería');
		expect(textOf((all.content.slides[1].elements[2] as ShapeEl).text)).toBe('café'); // locked
		expect(replaceInDeck(c, 'zzz', 'x').content).toBe(c);
	});
	test('replacing a whole text node with nothing drops the empty node', () => {
		const c = deck();
		const r = replaceInDeck(c, 'café', '', {}, { slide: 1, el: 'c', k: 0 });
		expect((r.content.slides[1].elements[1] as ShapeEl).text!.content![0].content).toEqual([]);
	});
});

describe('notes export', () => {
	test('one block per slide with title or fallback label', () => {
		const c = deck();
		expect(notesText(c, (n) => `Diapositiva ${n}`)).toBe('1. Diapositiva 1\nSaludar al público\n\n2. café\n');
	});
});
