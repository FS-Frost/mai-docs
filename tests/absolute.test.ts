// F4 in a formula: cycle A1 → $A$1 → A$1 → $A1 → A1 (Excel / Google Sheets).
import { describe, expect, test } from 'bun:test';
import { cycleRef, findRefs, toggleAbsolute } from '../src/lib/sheets/formula/absolute.ts';

describe('F4 absolute references', () => {
	test('full cycle of a cell, a range, whole columns and rows', () => {
		const seq = (s: string, n: number) => Array.from({ length: n }, () => (s = cycleRef(s)));
		expect(seq('A1', 4)).toEqual(['$A$1', 'A$1', '$A1', 'A1']);
		expect(seq('B2:C10', 4)).toEqual(['$B$2:$C$10', 'B$2:C$10', '$B2:$C10', 'B2:C10']);
		expect(seq('A:C', 2)).toEqual(['$A:$C', 'A:C']);
		expect(seq('1:3', 2)).toEqual(['$1:$3', '1:3']);
	});

	test('finds references, not names, function calls, sheet names or quoted text', () => {
		const f = '=LOG10(A1)+Hoja1!B2+"C3"+\'Hoja 2\'!$D$4+SUMA(E5:F6;G:G)';
		expect(findRefs(f).map((r) => r.text)).toEqual(['A1', 'B2', '$D$4', 'E5:F6', 'G:G']);
	});

	test('the caret picks the reference it is in or right after', () => {
		expect(toggleAbsolute('=A1+B1', 3)).toEqual({ text: '=$A$1+B1', from: 5, to: 5 });
		expect(toggleAbsolute('=A1+B1', 4)).toEqual({ text: '=A1+$B$1', from: 8, to: 8 });
		expect(toggleAbsolute('=A1+B1', 2)).toEqual({ text: '=$A$1+B1', from: 5, to: 5 });
		expect(toggleAbsolute('=SUMA(A1:B2;3)', 11)).toEqual({ text: '=SUMA($A$1:$B$2;3)', from: 15, to: 15 });
		expect(toggleAbsolute('=1+2', 4)).toBeNull();
		expect(toggleAbsolute('="A1"', 4)).toBeNull();
	});

	test('repeated F4 keeps cycling the same reference', () => {
		let s = { text: '=A1*2', from: 3, to: 3 };
		const seen: string[] = [];
		for (let i = 0; i < 4; i++) {
			s = toggleAbsolute(s.text, s.from, s.to)!;
			seen.push(s.text);
		}
		expect(seen).toEqual(['=$A$1*2', '=A$1*2', '=$A1*2', '=A1*2']);
	});

	test('a selection changes every reference in it and stays selected', () => {
		expect(toggleAbsolute('=A1+B1*C1', 1, 6)).toEqual({ text: '=$A$1+$B$1*C1', from: 1, to: 10 });
		expect(toggleAbsolute('=A1+B1*C1', 0, 9)).toEqual({ text: '=$A$1+$B$1*$C$1', from: 0, to: 15 });
	});
});
