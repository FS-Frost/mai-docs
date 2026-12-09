// Formula entry conveniences (Google Sheets): Enter closes what was left open; Ctrl+D / Ctrl+R copy fill.
import { describe, expect, test } from 'bun:test';
import { autoClose, parseInput } from '../src/lib/sheets/input.ts';
import { copyFillChanges } from '../src/lib/sheets/ops.ts';
import { cellKey } from '../src/lib/sheets/addr.ts';
import { newSheet } from '../src/lib/sheets/model.ts';

describe('auto-close on Enter', () => {
	test('closes parentheses, braces and an open string, in order', () => {
		expect(autoClose('SUM(A1:A3')).toBe('SUM(A1:A3)');
		expect(autoClose('IF(A1>0,ROUND(B1,2')).toBe('IF(A1>0,ROUND(B1,2))');
		expect(autoClose('CONCAT("a","b')).toBe('CONCAT("a","b")');
		expect(autoClose('SUM({1,2;3,4')).toBe('SUM({1,2;3,4})');
		// Parentheses inside strings and quoted sheet names do not count.
		expect(autoClose('LEN("(("')).toBe('LEN("((")');
		expect(autoClose("SUM('Mi (hoja)'!A1:A3")).toBe("SUM('Mi (hoja)'!A1:A3)");
		expect(autoClose('"say ""hi""')).toBe('"say ""hi"""');
	});
	test('leaves alone balanced text and real errors', () => {
		expect(autoClose('SUM(A1)')).toBe('SUM(A1)');
		expect(autoClose('SUM(A1))')).toBe('SUM(A1))');
		expect(autoClose('SUM(A1}')).toBe('SUM(A1}');
	});
	test('parseInput stores the closed formula in both languages', () => {
		expect(parseInput('=SUM(A1:A3', 'en')).toEqual({ f: 'SUM(A1:A3)' });
		expect(parseInput('=SUMA(A1:A3;1,5', 'es')).toEqual({ f: 'SUM(A1:A3,1.5)' });
		expect(parseInput('=SI(A1>0;"sí', 'es')).toEqual({ f: 'IF(A1>0,"sí")' });
		// Still unparseable after closing: kept as typed (the cell shows #ERROR!).
		expect(parseInput('=SUM(A1:+', 'en')).toEqual({ f: 'SUM(A1:+' });
		// A date function closed on Enter still gets a date format.
		expect(parseInput('=DATE(2024,1,31', 'en').numFmt).toBeTruthy();
	});
});

describe('Ctrl+D / Ctrl+R', () => {
	const sheet = () => {
		const s = newSheet('S');
		s.cells.set(cellKey(0, 0), { v: 1 });
		s.cells.set(cellKey(0, 1), { f: 'A1*2', v: 2 });
		s.cells.set(cellKey(1, 0), { v: 'Item1' });
		return s;
	};
	test('a range copies its first row down, formulas shifted, no series', () => {
		const ch = copyFillChanges(sheet(), { r1: 0, c1: 0, r2: 2, c2: 1 }, 'down');
		expect(ch).toEqual([
			[cellKey(1, 0), { v: 1 }],
			[cellKey(2, 0), { v: 1 }],
			[cellKey(1, 1), { f: 'A2*2', v: 2 }],
			[cellKey(2, 1), { f: 'A3*2', v: 2 }]
		]);
	});
	test('a single row copies the row above; a single column copies the column to the left', () => {
		expect(copyFillChanges(sheet(), { r1: 2, c1: 0, r2: 2, c2: 0 }, 'down')).toEqual([[cellKey(2, 0), { v: 'Item1' }]]);
		expect(copyFillChanges(sheet(), { r1: 0, c1: 2, r2: 0, c2: 2 }, 'right')).toEqual([[cellKey(0, 2), { f: 'B1*2', v: 2 }]]);
		expect(copyFillChanges(sheet(), { r1: 0, c1: 0, r2: 0, c2: 3 }, 'down')).toEqual([]);
	});
});

describe('automatic percent entry (like Excel)', () => {
	test('a plain number typed into a percent cell', () => {
		expect(parseInput('60', 'es', '0%')).toEqual({ v: 0.6 });
		expect(parseInput('0,6', 'es', '0%')).toEqual({ v: 0.6 });
		expect(parseInput('-0,5', 'es', '0.00%')).toEqual({ v: -0.5 });
		expect(parseInput('-50', 'en', '0.00%')).toEqual({ v: -0.5 });
		expect(parseInput('1', 'en', '0%')).toEqual({ v: 0.01 });
		expect(parseInput('0', 'en', '0%')).toEqual({ v: 0 });
		expect(parseInput('12,5', 'es', '0.0%')).toEqual({ v: 0.125 });
	});
	test('typed % and other cells keep their value', () => {
		expect(parseInput('60%', 'es', '0%')).toEqual({ v: 0.6 });
		expect(parseInput('60', 'es', '#,##0.00')).toEqual({ v: 60 });
		expect(parseInput('60', 'es', '"%"0')).toEqual({ v: 60 });
		expect(parseInput('60', 'es')).toEqual({ v: 60 });
	});
	test('pasted text is not converted', () => {
		expect(parseInput('60', 'es', '0%', { paste: true })).toEqual({ v: 60 });
	});
});
