/**
 * Where to put a floating panel of size w×h opened at (x, y) so that it stays inside a viewport of vw×vh:
 * to the right of / below the point when it fits, flipped left / up otherwise, and never past the 8 px margin.
 * A panel taller than the viewport is pinned to the top margin (the caller caps its height and lets it scroll).
 */
export function placeAt(x: number, y: number, w: number, h: number, vw: number, vh: number, m = 8): { left: number; top: number } {
	const left = x + w + m > vw ? Math.max(m, Math.min(x - w, vw - w - m)) : x;
	const top = y + h + m > vh ? Math.max(m, Math.min(y - h, vh - h - m)) : y;
	return { left, top };
}
