// Data validation: rule checks, grouping of exceljs per-cell entries, structural shifts, .xlsx round trip.
import { describe, expect, test } from 'bun:test';
import { cellKey } from '../src/lib/sheets/addr.ts';
import { readXlsx, writeXlsx } from '../src/lib/sheets/io/xlsx.ts';
import { fromContent, newWorkbook } from '../src/lib/sheets/model.ts';
import { insertOrDelete, renameSheet } from '../src/lib/sheets/ops.ts';
import { checkboxToggle, groupCells, isValid, validationAt, type Validation } from '../src/lib/sheets/validation.ts';
import { dateSerial } from '../src/lib/sheets/values.ts';

describe('rule checks', () => {
	test('lists, checkbox, numbers, dates, text, formula; blanks always pass', () => {
		expect(isValid({ kind: 'list', items: ['Sí', 'No'] }, 'sí')).toBe(true);
		expect(isValid({ kind: 'list', items: ['Sí', 'No'] }, 'Quizás')).toBe(false);
		expect(isValid({ kind: 'listRange', range: 'A1:A3' }, 'b', { listValues: () => ['a', 'b'] })).toBe(true);
		expect(isValid({ kind: 'checkbox' }, true)).toBe(true);
		expect(isValid({ kind: 'checkbox' }, 'x')).toBe(false);
		expect(isValid({ kind: 'checkbox', checked: 'Hecho', unchecked: '' }, 'hecho')).toBe(true);
		expect(isValid({ kind: 'number', op: 'between', a: 1, b: 10 }, 5)).toBe(true);
		expect(isValid({ kind: 'number', op: 'gt', a: 100 }, 50)).toBe(false);
		expect(isValid({ kind: 'number', op: 'gt', a: 100 }, 'mucho')).toBe(false);
		expect(isValid({ kind: 'date', op: 'after', a: dateSerial(2024, 1, 1) }, dateSerial(2024, 6, 1) + 0.5)).toBe(true);
		expect(isValid({ kind: 'date', op: 'valid' }, 'ayer')).toBe(false);
		expect(isValid({ kind: 'text', op: 'contains', value: 'sur' }, 'Zona Sur')).toBe(true);
		expect(isValid({ kind: 'text', op: 'email' }, 'ana@ejemplo.cl')).toBe(true);
		expect(isValid({ kind: 'text', op: 'email' }, 'ana@')).toBe(false);
		expect(isValid({ kind: 'text', op: 'url' }, 'https://ejemplo.cl/x')).toBe(true);
		expect(isValid({ kind: 'formula', f: 'A1>0' }, 3, { evalFormula: () => true })).toBe(true);
		expect(isValid({ kind: 'formula', f: 'A1>0' }, 3, { evalFormula: () => false })).toBe(false);
		expect(isValid({ kind: 'number', op: 'gt', a: 100 }, '')).toBe(true);
	});

	test('checkbox toggle and the last rule wins', () => {
		expect(checkboxToggle({ kind: 'checkbox' }, true)).toBe(false);
		expect(checkboxToggle({ kind: 'checkbox' }, null)).toBe(true);
		expect(checkboxToggle({ kind: 'checkbox', checked: 'Sí', unchecked: 'No' }, 'No')).toBe('Sí');
		const a: Validation = { id: 'a', ranges: [{ r1: 0, c1: 0, r2: 9, c2: 0 }], rule: { kind: 'checkbox' }, reject: false };
		const b: Validation = { id: 'b', ranges: [{ r1: 5, c1: 0, r2: 5, c2: 0 }], rule: { kind: 'list', items: ['x'] }, reject: true };
		expect(validationAt([a, b], 5, 0)?.id).toBe('b');
		expect(validationAt([a, b], 4, 0)?.id).toBe('a');
		expect(validationAt([a, b], 4, 1)).toBeUndefined();
	});

	test('per-cell entries are regrouped into rectangles', () => {
		const keys = [cellKey(0, 0), cellKey(0, 1), cellKey(1, 0), cellKey(1, 1), cellKey(3, 2)];
		expect(groupCells(keys)).toEqual([
			{ r1: 0, r2: 1, c1: 0, c2: 1 },
			{ r1: 3, r2: 3, c1: 2, c2: 2 }
		]);
	});
});

describe('structure and files', () => {
	test('ranges, list ranges and formulas follow inserted rows and renamed sheets', () => {
		const wb = newWorkbook('Datos');
		const s = wb.sheets[0];
		s.validations = [
			{ id: '1', ranges: [{ r1: 2, c1: 0, r2: 5, c2: 0 }], rule: { kind: 'listRange', range: 'Datos!$C$1:$C$3' }, reject: false },
			{ id: '2', ranges: [{ r1: 2, c1: 1, r2: 5, c2: 1 }], rule: { kind: 'formula', f: 'B3>0' }, reject: true }
		];
		insertOrDelete(wb, s.id, 'row', 0, 2, 'insert');
		expect(s.validations[0].ranges[0]).toEqual({ r1: 4, c1: 0, r2: 7, c2: 0 });
		expect(s.validations[0].rule).toEqual({ kind: 'listRange', range: 'Datos!$C$3:$C$5' });
		expect(s.validations[1].rule).toEqual({ kind: 'formula', f: 'B5>0' });
		renameSheet(wb, s.id, 'Base');
		expect(s.validations[0].rule).toEqual({ kind: 'listRange', range: 'Base!$C$3:$C$5' });
		insertOrDelete(wb, s.id, 'row', 4, 4, 'delete');
		expect(s.validations.length).toBe(0);
	});

	test('round trip through .xlsx keeps every kind (text rules come back as formulas)', async () => {
		const wb = newWorkbook('S');
		const s = wb.sheets[0];
		s.cells.set(cellKey(0, 0), { v: 'x' });
		s.validations = [
			{ id: 'l', ranges: [{ r1: 0, c1: 0, r2: 4, c2: 0 }], rule: { kind: 'list', items: ['Sí', 'No'] }, reject: true, help: 'Elige' },
			{ id: 'r', ranges: [{ r1: 0, c1: 1, r2: 4, c2: 1 }], rule: { kind: 'listRange', range: 'S!$E$1:$E$3' }, reject: false },
			{ id: 'c', ranges: [{ r1: 0, c1: 2, r2: 4, c2: 2 }], rule: { kind: 'checkbox' }, reject: false },
			{ id: 'n', ranges: [{ r1: 0, c1: 3, r2: 4, c2: 3 }], rule: { kind: 'number', op: 'between', a: 1, b: 10 }, reject: true },
			{ id: 'd', ranges: [{ r1: 0, c1: 5, r2: 4, c2: 5 }], rule: { kind: 'date', op: 'after', a: dateSerial(2024, 1, 1) }, reject: false },
			{ id: 'f', ranges: [{ r1: 1, c1: 6, r2: 4, c2: 6 }], rule: { kind: 'formula', f: 'G2>A2' }, reject: true },
			{ id: 't', ranges: [{ r1: 0, c1: 7, r2: 1, c2: 7 }], rule: { kind: 'text', op: 'contains', value: 'sur' }, reject: false }
		];
		const bytes = await writeXlsx(wb);
		const { content, lost } = await readXlsx(bytes, (n) => `S${n}`, async () => 'x');
		expect(lost).not.toContain('validations');
		const back = fromContent(content).sheets[0].validations;
		const by = (c: number) => back.find((v) => v.ranges[0].c1 === c)!;
		expect(by(0)).toMatchObject({ ranges: [{ r1: 0, c1: 0, r2: 4, c2: 0 }], rule: { kind: 'list', items: ['Sí', 'No'] }, reject: true, help: 'Elige' });
		expect(by(1).rule).toEqual({ kind: 'listRange', range: 'S!$E$1:$E$3' });
		expect(by(2).rule).toEqual({ kind: 'checkbox' });
		expect(by(3)).toMatchObject({ rule: { kind: 'number', op: 'between', a: 1, b: 10 }, reject: true });
		expect(by(5).rule).toEqual({ kind: 'date', op: 'after', a: dateSerial(2024, 1, 1), b: undefined });
		expect(by(6)).toMatchObject({ ranges: [{ r1: 1, c1: 6, r2: 4, c2: 6 }], rule: { kind: 'formula', f: 'G2>A2' } });
		expect(by(7).rule).toEqual({ kind: 'formula', f: 'ISNUMBER(SEARCH("sur",H1))' });
	});
});
