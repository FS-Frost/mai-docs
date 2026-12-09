import { describe, expect, test } from 'bun:test';
import { contrast, parseColor, readableColor } from '../src/lib/sheets/contrast.ts';
import { condRule, stylePatch } from '../src/lib/ai/sheet-ops.ts';

const DARK = { surface: '#1d2027', fg: '#e7e8eb' };
const LIGHT = { surface: '#ffffff', fg: '#1c1f26' };
const show = (text: string | undefined, fill: string | undefined, t: { surface: string; fg: string }) => readableColor(text, fill, t.surface, t.fg);

describe('cell text contrast', () => {
	test('colors are read in the usual forms', () => {
		expect(parseColor('#fff')).toEqual([255, 255, 255]);
		expect(parseColor('#1D2027')).toEqual([29, 32, 39]);
		expect(parseColor('#11223344')).toEqual([17, 34, 51]);
		expect(parseColor('rgb(1, 2, 3)')).toEqual([1, 2, 3]);
		expect(parseColor('red')).toBeNull();
		expect(contrast('#000', '#fff')).toBeCloseTo(21, 5);
	});
	test('dark theme: light fill without a text color shows black', () => {
		expect(show(undefined, '#f3f4f6', DARK)).toBe('#000000');
		expect(show(undefined, '#e7f0fe', DARK)).toBe('#000000');
	});
	test('dark theme: black text without a fill shows white', () => {
		expect(show('#000000', undefined, DARK)).toBe('#ffffff');
	});
	test('readable combinations stay as they are', () => {
		expect(show(undefined, undefined, DARK)).toBeUndefined();
		expect(show(undefined, '#1e3a8a', DARK)).toBeUndefined();
		expect(show('#c00000', '#ffffff', DARK)).toBe('#c00000');
		expect(show('#ffffff', '#1e3a8a', LIGHT)).toBe('#ffffff');
		expect(show(undefined, '#f3f4f6', LIGHT)).toBeUndefined();
	});
	test('light theme: white text without a fill shows black; unknown colors are left alone', () => {
		expect(show('#ffffff', undefined, LIGHT)).toBe('#000000');
		expect(show('tomato', undefined, LIGHT)).toBe('tomato');
	});
});

describe('assistant formatting contrast', () => {
	test('format_cells rejects unreadable fill + text color pairs', () => {
		expect(() => stylePatch({ fill: '#f3f4f6', color: '#ffffff' })).toThrow('contrast');
		expect(stylePatch({ fill: '#f3f4f6', color: '#1f2937' })).toEqual({ fill: '#f3f4f6', color: '#1f2937' });
		expect(stylePatch({ fill: '#f3f4f6' })).toEqual({ fill: '#f3f4f6' });
	});
	test('conditional formatting too', () => {
		const g = { r1: 0, c1: 0, r2: 1, c2: 1 };
		expect(() => condRule(g, { type: 'single', condition: 'gt', value: '1', fill: '#ffff00', color: '#ffffff' })).toThrow('contrast');
	});
});
