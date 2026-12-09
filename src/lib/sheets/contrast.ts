// Readable cell text (pure): WCAG contrast between the text color shown and the background behind it. Display
// only — the stored colors never change.

type RGB = [number, number, number];

/** #rgb, #rrggbb, #rrggbbaa (alpha ignored) or rgb()/rgba(); null for anything else. */
export function parseColor(c: string | undefined): RGB | null {
	if (!c) return null;
	const s = c.trim().toLowerCase();
	let m = /^#([0-9a-f]{3})$/.exec(s);
	if (m) return [...m[1]].map((h) => parseInt(h + h, 16)) as RGB;
	m = /^#([0-9a-f]{6})([0-9a-f]{2})?$/.exec(s);
	if (m) return [0, 2, 4].map((i) => parseInt(m![1].slice(i, i + 2), 16)) as RGB;
	m = /^rgba?\(\s*(\d+(?:\.\d+)?)[\s,]+(\d+(?:\.\d+)?)[\s,]+(\d+(?:\.\d+)?)/.exec(s);
	if (m) return [Number(m[1]), Number(m[2]), Number(m[3])];
	return null;
}

function luminance([r, g, b]: RGB): number {
	const f = (v: number) => {
		v /= 255;
		return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
	};
	return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}

/** WCAG contrast ratio (1–21); null when a color cannot be read. */
export function contrast(a: string | undefined, b: string | undefined): number | null {
	const x = parseColor(a);
	const y = parseColor(b);
	if (!x || !y) return null;
	const l1 = luminance(x);
	const l2 = luminance(y);
	return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

export const MIN_SHOWN = 3;
export const MIN_ASSISTANT = 4.5;

/**
 * Text color to show for a cell: its own color (`text`) or the theme's (`fg`), unless that has a contrast below 3:1
 * against the background (the cell `fill`, else the grid `surface`) — then black or white, whichever reads better.
 * Returns undefined when the theme color is fine and the cell has no color of its own (nothing to set).
 */
export function readableColor(text: string | undefined, fill: string | undefined, surface: string, fg: string): string | undefined {
	const bg = fill || surface;
	const shown = text || fg;
	const c = contrast(shown, bg);
	if (c === null || c >= MIN_SHOWN) return text;
	return (contrast('#000000', bg) ?? 0) >= (contrast('#ffffff', bg) ?? 0) ? '#000000' : '#ffffff';
}
