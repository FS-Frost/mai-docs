import { describe, expect, test } from 'bun:test';
import { storageSummary } from '../src/lib/storage/usage.ts';

describe('storageSummary', () => {
	test('splits usage into files, trash and other', () => {
		const s = storageSummary(10_000, 1_000_000, 6_000, 1_000);
		expect(s.free).toBe(990_000);
		expect(s.ratio).toBeCloseTo(0.01);
		expect(s.level).toBe('ok');
		expect(s.other).toBe(3_000);
	});

	test('other never goes negative when the estimate is below the file sizes', () => {
		expect(storageSummary(5_000, 1_000_000, 6_000, 1_000).other).toBe(0);
	});

	test('levels at 80 % and 95 %', () => {
		expect(storageSummary(79, 100, 0, 0).level).toBe('ok');
		expect(storageSummary(80, 100, 0, 0).level).toBe('warn');
		expect(storageSummary(94, 100, 0, 0).level).toBe('warn');
		expect(storageSummary(95, 100, 0, 0).level).toBe('full');
	});

	test('usage above quota is clamped', () => {
		const s = storageSummary(120, 100, 0, 0);
		expect(s.ratio).toBe(1);
		expect(s.free).toBe(0);
		expect(s.level).toBe('full');
	});

	test('missing quota gives ratio 0', () => {
		const s = storageSummary(100, 0, 0, 0);
		expect(s.ratio).toBe(0);
		expect(s.level).toBe('ok');
	});
});
