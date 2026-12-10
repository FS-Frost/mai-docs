// Assistant panel width (dragging its left edge): one global value in localStorage['mai.aiWidth'].
export const DEFAULT_W = 384;
export const MIN_W = 320;
export const MAX_FRAC = 0.6;
export const KEY_STEP = 16;
export const WIDTH_KEY = 'mai.aiWidth';

/** Largest width for a window `vw` px wide: 60 % of it, never below the minimum. */
export const maxWidth = (vw: number) => Math.max(MIN_W, Math.floor(vw * MAX_FRAC));

/** Clamps a width to [320, 60 % of the window]; anything not a number = default. */
export function clampWidth(w: number, vw: number): number {
	if (!Number.isFinite(w)) w = DEFAULT_W;
	return Math.round(Math.min(maxWidth(vw), Math.max(MIN_W, w)));
}

/** The panel sits on the right: moving the pointer left (smaller x) widens it. */
export const dragWidth = (startW: number, startX: number, x: number, vw: number) => clampWidth(startW + (startX - x), vw);

/** ←/→ on the focused handle: ← widens, → narrows (the edge moves with the arrow). */
export function keyWidth(w: number, key: string, vw: number): number | null {
	if (key === 'ArrowLeft') return clampWidth(w + KEY_STEP, vw);
	if (key === 'ArrowRight') return clampWidth(w - KEY_STEP, vw);
	if (key === 'Home') return clampWidth(MIN_W, vw);
	if (key === 'End') return maxWidth(vw);
	return null;
}

export function readWidth(): number {
	try {
		const v = Number(localStorage.getItem(WIDTH_KEY));
		return v > 0 ? v : DEFAULT_W;
	} catch {
		return DEFAULT_W;
	}
}

export function saveWidth(w: number) {
	try {
		if (w === DEFAULT_W) localStorage.removeItem(WIDTH_KEY);
		else localStorage.setItem(WIDTH_KEY, String(w));
	} catch {
		/* private mode */
	}
}
