// Unknown extensions open as plain text only when the content is text.
import { describe, expect, test } from 'bun:test';
import { looksLikeText } from '../src/lib/files/text-detect.ts';

const enc = (s: string) => new TextEncoder().encode(s);

describe('looksLikeText', () => {
	test('UTF-8 text (code, accents, emoji, empty) is text', () => {
		expect(looksLikeText(enc('SELECT * FROM t WHERE n = 1;\n\tORDER BY id;'))).toBe(true);
		expect(looksLikeText(enc('<?php echo "año ñandú 🎉"; ?>'))).toBe(true);
		expect(looksLikeText(new Uint8Array())).toBe(true);
	});

	test('a multi-byte character cut at the end of the sample is still text', () => {
		const b = enc('ñandú');
		expect(looksLikeText(b.slice(0, b.length - 1))).toBe(true);
	});

	test('binary (NUL bytes, PNG/ZIP headers, invalid UTF-8) is not text', () => {
		expect(looksLikeText(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13]))).toBe(false);
		expect(looksLikeText(new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0x14, 0, 0, 0]))).toBe(false);
		expect(looksLikeText(new Uint8Array([0x61, 0xff, 0xfe, 0x62]))).toBe(false);
		// Latin-1 "año" (0xF1 alone) is not valid UTF-8: rejected (accepted limitation).
		expect(looksLikeText(new Uint8Array([0x61, 0xf1, 0x6f]))).toBe(false);
	});
});
