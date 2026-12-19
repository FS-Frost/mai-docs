// Conditional formatting: conditions, color scales, structural shifts, .xlsx round trip.
import { describe, expect, test } from 'bun:test';
import { cellKey } from '../src/lib/sheets/addr.ts';
import { condMatches, mix, numbersIn, pointValue, scaleColor, type CfRule } from '../src/lib/sheets/condformat.ts';
import { readXlsx, writeXlsx } from '../src/lib/sheets/io/xlsx.ts';
import { fromContent, newWorkbook } from '../src/lib/sheets/model.ts';
import { insertOrDelete } from '../src/lib/sheets/ops.ts';
import { dateSerial } from '../src/lib/sheets/values.ts';

const ctx = (shown = '', today = dateSerial(2026, 12, 3)) => ({ shown, today });

describe('conditions', () => {
	test('numbers, text, empty, dates, formulas', () => {
		expect(condMatches({ kind: 'number', op: 'gt', a: 100 }, 150, ctx())).toBe(true);
		expect(condMatches({ kind: 'number', op: 'gt', a: 100 }, 50, ctx())).toBe(false);
		expect(condMatches({ kind: 'number', op: 'between', a: 10, b: 1 }, 5, ctx())).toBe(true);
		expect(condMatches({ kind: 'text', op: 'contains', value: 'SUR' }, 'Zona sur', ctx('Zona sur'))).toBe(true);
		expect(condMatches({ kind: 'text', op: 'startsWith', value: 'zo' }, 'Zona', ctx('Zona'))).toBe(true);
		expect(condMatches({ kind: 'text', op: 'equals', value: 'sí' }, 'Sí', ctx('Sí'))).toBe(true);
		expect(condMatches({ kind: 'empty' }, null, ctx())).toBe(true);
		expect(condMatches({ kind: 'notEmpty' }, 0, ctx('0'))).toBe(true);
		const today = dateSerial(2026, 12, 3);
		expect(condMatches({ kind: 'date', op: 'is', when: 'today' }, today + 0.75, ctx('', today))).toBe(true);
		expect(condMatches({ kind: 'date', op: 'is', when: 'pastWeek' }, today - 3, ctx('', today))).toBe(true);
		expect(condMatches({ kind: 'date', op: 'before', when: 'exact', value: today }, today - 1, ctx('', today))).toBe(true);
		expect(condMatches({ kind: 'formula', f: '$C1="Sí"' }, 'x', { ...ctx(), evalFormula: () => true })).toBe(true);
	});

	test('color scales: min/max, midpoint, percentiles', () => {
		const nums = [0, 50, 100];
		const two: Extract<CfRule, { type: 'scale' }> = { id: 's', ranges: [], type: 'scale', min: { kind: 'min', color: '#ffffff' }, max: { kind: 'max', color: '#000000' } };
		expect(scaleColor(two, 0, nums)).toBe('#ffffff');
		expect(scaleColor(two, 100, nums)).toBe('#000000');
		expect(scaleColor(two, 50, nums)).toBe(mix('#ffffff', '#000000', 0.5));
		expect(scaleColor(two, 'x', nums)).toBeUndefined();
		const three = { ...two, mid: { kind: 'percentile' as const, value: 50, color: '#ff0000' } };
		expect(scaleColor(three, 50, nums)).toBe('#ff0000');
		expect(pointValue({ kind: 'percent', value: 25, color: '' }, nums)).toBe(25);
		expect(numbersIn([{ r1: 0, c1: 0, r2: 2, c2: 0 }], (r) => [3, 'a', 1][r])).toEqual([1, 3]);
	});
});

describe('structure and files', () => {
	test('ranges and custom formulas follow inserted rows', () => {
		const wb = newWorkbook('S');
		const s = wb.sheets[0];
		s.condFormats = [{ id: 'f', ranges: [{ r1: 0, c1: 0, r2: 9, c2: 3 }], type: 'single', cond: { kind: 'formula', f: '$C1="Sí"' }, style: { fill: '#b7e1cd' } }];
		insertOrDelete(wb, s.id, 'row', 0, 1, 'insert');
		expect(s.condFormats[0].ranges[0]).toEqual({ r1: 1, c1: 0, r2: 10, c2: 3 });
		expect((s.condFormats[0] as { cond: { f: string } }).cond.f).toBe('$C2="Sí"');
	});

	test('round trip through .xlsx keeps priority, styles and kinds', async () => {
		const wb = newWorkbook('S');
		const s = wb.sheets[0];
		s.cells.set(cellKey(0, 0), { v: 1 });
		const r = { r1: 0, c1: 0, r2: 9, c2: 0 };
		s.condFormats = [
			{ id: '1', ranges: [r], type: 'single', cond: { kind: 'number', op: 'gt', a: 100 }, style: { fill: '#ff0000', color: '#ffffff', bold: true } },
			{ id: '2', ranges: [r], type: 'single', cond: { kind: 'text', op: 'contains', value: 'sur' }, style: { italic: true } },
			{ id: '3', ranges: [r], type: 'single', cond: { kind: 'empty' }, style: { fill: '#eeeeee' } },
			{ id: '4', ranges: [{ r1: 0, c1: 0, r2: 9, c2: 3 }], type: 'single', cond: { kind: 'formula', f: '$C1="Sí"' }, style: { fill: '#b7e1cd' } },
			{ id: '5', ranges: [{ r1: 0, c1: 1, r2: 9, c2: 1 }], type: 'scale', min: { kind: 'min', color: '#e67c73' }, mid: { kind: 'percentile', value: 50, color: '#ffd666' }, max: { kind: 'max', color: '#57bb8a' } },
			{ id: '6', ranges: [r], type: 'single', cond: { kind: 'text', op: 'equals', value: 'Sí' }, style: { strike: true } }
		];
		const bytes = await writeXlsx(wb);
		const { content, lost } = await readXlsx(bytes, (n) => `S${n}`, async () => 'x');
		expect(lost).not.toContain('conditional');
		const back = fromContent(content).sheets[0].condFormats;
		expect(back.map((x) => (x.type === 'scale' ? 'scale' : x.cond.kind))).toEqual(['number', 'text', 'empty', 'formula', 'scale', 'text']);
		expect(back[0]).toMatchObject({ cond: { kind: 'number', op: 'gt', a: 100 }, style: { fill: '#ff0000', color: '#ffffff', bold: true } });
		expect(back[1]).toMatchObject({ cond: { kind: 'text', op: 'contains', value: 'sur' }, style: { italic: true } });
		expect(back[3]).toMatchObject({ ranges: [{ r1: 0, c1: 0, r2: 9, c2: 3 }], cond: { kind: 'formula', f: '$C1="Sí"' } });
		expect(back[4]).toMatchObject({ type: 'scale', min: { kind: 'min', color: '#e67c73' }, mid: { kind: 'percentile', value: 50, color: '#ffd666' }, max: { kind: 'max', color: '#57bb8a' } });
		expect(back[5]).toMatchObject({ cond: { kind: 'text', op: 'equals', value: 'Sí' }, style: { strike: true } });
	}, 30_000); // exceljs load + write + read: over 5 s when the whole suite runs in parallel
});
