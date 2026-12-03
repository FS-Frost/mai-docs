// Formulas per UI language (Google Sheets style): canonical storage, Spanish display/input, parse errors.
import { describe, expect, test } from 'bun:test';
import { fromCanonical, toCanonical } from '../src/lib/sheets/formula/locale.ts';
import { isKnownFunction } from '../src/lib/sheets/formula/functions.ts';
import { callAt } from '../src/lib/sheets/formula/signatures.ts';
import { editText, parseInput } from '../src/lib/sheets/input.ts';
import { Engine } from '../src/lib/sheets/formula/engine.ts';
import { cellKey } from '../src/lib/sheets/addr.ts';
import { newWorkbook } from '../src/lib/sheets/model.ts';

const es = (s: string) => toCanonical(s, 'es', isKnownFunction);
const B = '\\';

describe('Spanish ↔ canonical', () => {
	const pairs: [string, string][] = [
		['2/10,2', '2/10.2'],
		['A1 * 0,19', 'A1 * 0.19'],
		['SUMA(A1:A3;5)*1,5', 'SUM(A1:A3,5)*1.5'],
		['SI(A1>1;"sí; no, 1,5";"no")', 'IF(A1>1,"sí; no, 1,5","no")'],
		["SUMA('Hoja 1, b'!A1;Hoja2!B2:C3)", "SUM('Hoja 1, b'!A1,Hoja2!B2:C3)"],
		[`{1${B}2;3${B}4}`, '{1,2;3,4}'],
		['Y(VERDADERO;FALSO)', 'AND(TRUE,FALSE)'],
		['AÑO(HOY())', 'YEAR(TODAY())'],
		['BUSCARV(A1;B:C;2;FALSO)', 'VLOOKUP(A1,B:C,2,FALSE)'],
		['DECIMAL(1,5;2)', 'FIXED(1.5,2)'],
		['CONV.DECIMAL("FF";16)', 'DECIMAL("FF",16)'],
		['SI.ERROR(1/0;"x")', 'IFERROR(1/0,"x")'],
		['A1&"""a;b"""', 'A1&"""a;b"""'],
		['#N/A', '#N/A'],
		['1,5E3', '1.5E3']
	];
	test.each(pairs)('%s ⇄ %s', (spanish, canonical) => {
		expect(es(spanish)).toBe(canonical);
		expect(fromCanonical(canonical, 'es')).toBe(spanish);
	});

	test('English names and separators are tolerated in Spanish', () => {
		expect(es('SUM(A1;B1)')).toBe('SUM(A1,B1)');
		expect(es('SUMA(A1,B1)')).toBe('SUM(A1,B1)'); // "," next to a reference is not a decimal mark
		expect(es('ANO(HOY())')).toBe('YEAR(TODAY())'); // accent-free spelling
		expect(es('SUMA(1,5;2)')).toBe('SUM(1.5,2)'); // "1,5" is a number in Spanish (as in Sheets)
	});

	test('English input accepts Spanish names; English stays as typed', () => {
		expect(toCanonical('SUMA(1,2)', 'en', isKnownFunction)).toBe('SUM(1,2)');
		expect(toCanonical('DECIMAL("FF",16)', 'en', isKnownFunction)).toBe('DECIMAL("FF",16)');
		expect(toCanonical('if(true,1,2)', 'en', isKnownFunction)).toBe('IF(TRUE,1,2)');
		expect(fromCanonical('SUM(A1,1.5)', 'en')).toBe('SUM(A1,1.5)');
	});
});

describe('input and editing', () => {
	test('parseInput stores canonical, editText shows the UI language', () => {
		const p = parseInput('=SUMA(A1;2,5)', 'es');
		expect(p.f).toBe('SUM(A1,2.5)');
		expect(editText({ f: p.f }, 'es')).toBe('=SUMA(A1;2,5)');
		expect(editText({ f: p.f }, 'en')).toBe('=SUM(A1,2.5)');
		expect(parseInput('=HOY()', 'es').numFmt).toBe('dd/mm/yyyy');
		// Unreadable text is kept as typed and shown back unchanged.
		const bad = parseInput('=2/10,,2', 'es');
		expect(bad.f).toBe('2/10,,2');
		expect(editText({ f: bad.f }, 'es')).toBe('=2/10,,2');
	});

	test('argument index follows the separator of the language', () => {
		expect(callAt('=SUMA(1,5;', undefined, ';')).toEqual({ name: 'SUMA', arg: 1 });
		expect(callAt('=AÑO(', undefined, ';')).toEqual({ name: 'AÑO', arg: 0 });
		expect(callAt('=SUM(1,', undefined, ',')).toEqual({ name: 'SUM', arg: 1 });
	});
});

describe('engine', () => {
	function calc(cells: Record<string, string>) {
		const wb = newWorkbook('Hoja1');
		const s = wb.sheets[0];
		const keys = Object.keys(cells).map((a1) => {
			const c = a1.charCodeAt(0) - 65;
			const r = Number(a1.slice(1)) - 1;
			const k = cellKey(r, c);
			const p = parseInput(cells[a1], 'es');
			s.cells.set(k, p.f ? { f: p.f } : { v: p.v });
			return [a1, k] as const;
		});
		const e = new Engine(wb);
		e.rebuild();
		return Object.fromEntries(keys.map(([a1, k]) => [a1, s.cells.get(k)?.v]));
	}

	test('Spanish formulas evaluate; an unreadable one is #ERROR!', () => {
		const v = calc({ A1: '2', B1: '=A1/10,2', C1: '=SUMA(A1;B1)', D1: '=2/10,,2', E1: '=SI(A1>1;"sí";"no")' });
		expect(v.B1).toBeCloseTo(0.19608, 4);
		expect(v.C1).toBeCloseTo(2.19608, 4);
		expect(v.D1).toEqual({ e: '#ERROR!' });
		expect(v.E1).toBe('sí');
	});

	test('formulas stored with Spanish or dotted names still evaluate', () => {
		const wb = newWorkbook('Hoja1');
		const s = wb.sheets[0];
		s.cells.set(cellKey(0, 0), { f: 'SUMA(1,2)' });
		s.cells.set(cellKey(0, 1), { f: 'AÑO(DATE(2024,1,1))' });
		s.cells.set(cellKey(0, 2), { f: 'CEILING.MATH(1.2)' });
		new Engine(wb).rebuild();
		expect(s.cells.get(cellKey(0, 0))?.v).toBe(3);
		expect(s.cells.get(cellKey(0, 1))?.v).toBe(2024);
		expect(s.cells.get(cellKey(0, 2))?.v).toBe(2);
	});
});
