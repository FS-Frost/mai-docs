// Assistant edit ops for spreadsheets and presentations (pure parts of the adapters).
import { describe, expect, test } from 'bun:test';
import { cellChanges, condRule, rangeTsv, resolveTarget, stylePatch, usedRange } from '../src/lib/ai/sheet-ops.ts';
import { applySlideOp, changedSlides, deckOutline, replay, richText } from '../src/lib/ai/slide-ops.ts';
import { cellKey } from '../src/lib/sheets/addr.ts';
import { newWorkbook, newSheet, type Workbook } from '../src/lib/sheets/model.ts';
import { textOf, type ShapeEl } from '../src/lib/slides/model.ts';
import { deck } from './slides-fixture.ts';

function wb(): Workbook {
	const w = newWorkbook('Hoja1');
	const s = w.sheets[0];
	s.cells.set(cellKey(0, 0), { v: 'Categoría' });
	s.cells.set(cellKey(0, 1), { v: 'Importe' });
	s.cells.set(cellKey(1, 0), { v: 'Comida' });
	s.cells.set(cellKey(1, 1), { v: 12.5 });
	s.cells.set(cellKey(2, 1), { f: 'B2*2', v: 25 });
	w.sheets.push(newSheet('Datos 2024'));
	return w;
}

describe('sheet ops', () => {
	test('targets with and without sheet, planned sheets, errors', () => {
		const w = wb();
		expect(resolveTarget(w, 'B2:C3', w.active).range).toEqual({ r1: 1, c1: 1, r2: 2, c2: 2 });
		expect(resolveTarget(w, "'Datos 2024'!A1", w.active).sheet?.name).toBe('Datos 2024');
		expect(resolveTarget(w, 'Nueva!A1', w.active, ['Nueva']).sheet).toBeNull();
		expect(() => resolveTarget(w, 'Otra!A1', w.active)).toThrow('Sheet not found');
		expect(() => resolveTarget(w, 'ZZ', w.active)).toThrow('Invalid range');
	});
	test('cell changes: numbers, text, canonical formulas, clears; invalid formulas rejected', () => {
		const w = wb();
		const s = w.sheets[0];
		const r = cellChanges(w, s, { r: 1, c: 2 }, [[3, 'hola', '=SUM(B2:B3)'], [null, true, '2024-01-31']]);
		expect(r.changes.map(([, c]) => c)).toEqual([{ v: 3 }, { v: 'hola' }, { f: 'SUM(B2:B3)' }, undefined, { v: true }, r.changes[5][1]]);
		expect(r.changes[5][1]?.v).toBeTypeOf('number');
		expect(r.preview[0]).toEqual({ addr: 'C2', before: '', after: '3' });
		expect(cellChanges(w, s, { r: 2, c: 1 }, [['x']]).preview[0].before).toBe('=B2*2');
		expect(() => cellChanges(w, s, { r: 0, c: 0 }, [['=SUMA(A1;A2)']])).toThrow('Invalid formula');
		expect(() => cellChanges(w, s, { r: 0, c: 0 }, [])).toThrow();
	});
	test('style patch and conditional formatting rules', () => {
		expect(stylePatch({ bold: true, fill: '#FFEEAA', number_format: '0%' })).toEqual({ bold: true, fill: '#ffeeaa', numFmt: '0%' });
		expect(() => stylePatch({ fill: 'red' })).toThrow('#rrggbb');
		const g = { r1: 1, c1: 1, r2: 9, c2: 1 };
		const neg = condRule(g, { condition: 'lt', value: '0', color: '#cc0000' });
		expect(neg).toMatchObject({ type: 'single', cond: { kind: 'number', op: 'lt', a: 0 }, style: { color: '#cc0000' } });
		expect(condRule(g, { type: 'scale' })).toMatchObject({ type: 'scale', min: { kind: 'min' }, max: { kind: 'max' } });
		expect(condRule(g, { condition: 'formula', value: '=B2>AVERAGE($B$2:$B$10)' })).toMatchObject({ cond: { kind: 'formula', f: 'B2>AVERAGE($B$2:$B$10)' } });
		expect(() => condRule(g, { condition: 'weird' })).toThrow('Unknown condition');
	});
	test('used range and TSV context', () => {
		const w = wb();
		expect(usedRange(w.sheets[0])).toEqual({ r1: 0, c1: 0, r2: 2, c2: 1 });
		expect(usedRange(w.sheets[1])).toBeNull();
		expect(rangeTsv(w, w.sheets[0], usedRange(w.sheets[0])!)).toBe('\tA\tB\n1\tCategoría\tImporte\n2\tComida\t12.5\n3\t\t=B2*2');
	});
});

describe('slide ops', () => {
	test('add slides with layouts, bullets and notes after a position', () => {
		const c = deck();
		const n = c.slides.length;
		const r = applySlideOp(c, { name: 'add_slides', args: { after: 1, slides: [{ title: 'Resultados', body: '- Ventas +12 %\n- Margen 30 %', notes: 'Hablar de Q3' }, { layout: 'section', title: 'Cierre' }] } });
		expect(r.slides.length).toBe(n + 2);
		const s = r.slides[1];
		expect(s.layout).toBe('titleBody');
		const body = s.elements.find((e) => e.kind === 'shape' && e.ph === 'body') as ShapeEl;
		expect(body.text?.content?.[0].type).toBe('bulletList');
		expect(textOf(body.text)).toBe('Ventas +12 %\nMargen 30 %');
		expect(s.notes).toBe('Hablar de Q3');
		expect(r.slides[2].layout).toBe('section');
		expect(changedSlides(c, r).map((x) => x.id)).toEqual([s.id, r.slides[2].id]);
	});
	test('set text by role or id, notes, layout, move, delete; numbers follow earlier ops', () => {
		const c = deck();
		const title = c.slides[1].elements.find((e) => e.kind === 'shape' && e.ph === 'title')!;
		const r = replay(c, [
			{ name: 'set_text', args: { slide: 2, element: title.id, text: 'Nuevo título' } },
			{ name: 'set_notes', args: { slide: 2, notes: 'N' } },
			{ name: 'move_slide', args: { from: 2, to: 1 } },
			{ name: 'set_layout', args: { slide: 1, layout: 'twoCol' } },
			{ name: 'delete_slides', args: { slides: [4] } }
		]);
		expect(r.slides.length).toBe(c.slides.length - 1);
		expect(r.slides[0].id).toBe(c.slides[1].id);
		expect(r.slides[0].layout).toBe('twoCol');
		expect(textOf((r.slides[0].elements.find((e) => e.kind === 'shape' && e.ph === 'title') as ShapeEl).text)).toBe('Nuevo título');
		expect(r.slides[0].notes).toBe('N');
		expect(() => applySlideOp(c, { name: 'set_text', args: { slide: 9, element: 'title', text: 'x' } })).toThrow('does not exist');
		expect(() => applySlideOp(c, { name: 'delete_slides', args: { slides: [1, 2, 3, 4] } })).toThrow('every slide');
	});
	test('rich text and outline', () => {
		expect(richText('1. uno\n2. dos').content?.[0].type).toBe('orderedList');
		expect(richText('Hola\nmundo').content?.length).toBe(2);
		const out = deckOutline(deck(), 0);
		expect(out).toContain('Slide 1 [current] — layout title');
		expect(out).toContain('notes: Nota del orador');
	});
});
