// Visual image crop (block F), pure. The whole picture keeps its place while the visible box (the element)
// moves its edges inside it; crop = fractions of the whole picture trimmed from each side (pptx srcRect).
import type { ImageEl } from './model.ts';

export type CropDir = 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw';
export const MIN_SIZE = 8;

/** The whole (uncropped) picture in the element's local frame (origin = element top-left, unrotated). */
export function fullRect(el: Pick<ImageEl, 'w' | 'h' | 'crop'>): { x: number; y: number; w: number; h: number } {
	const c = el.crop ?? { l: 0, t: 0, r: 0, b: 0 };
	const W = el.w / Math.max(0.01, 1 - c.l - c.r);
	const H = el.h / Math.max(0.01, 1 - c.t - c.b);
	return { x: -c.l * W, y: -c.t * H, w: W, h: H };
}

const r4 = (v: number) => Math.round(v * 10000) / 10000;

/**
 * Drags crop handle `dir` by (ldx, ldy) in the element's local (unrotated) frame, starting from `orig`.
 * Returns the new box (x, y, w, h in slide coordinates, rotation kept around the new center) and crop.
 */
export function cropDrag(orig: ImageEl, dir: CropDir, ldx: number, ldy: number): Pick<ImageEl, 'x' | 'y' | 'w' | 'h' | 'crop'> {
	const F = fullRect(orig);
	let L = 0;
	let T = 0;
	let R = orig.w;
	let B = orig.h;
	if (dir.includes('w')) L = Math.min(Math.max(ldx, F.x), R - MIN_SIZE);
	if (dir.includes('e')) R = Math.max(Math.min(orig.w + ldx, F.x + F.w), L + MIN_SIZE);
	if (dir.includes('n')) T = Math.min(Math.max(ldy, F.y), B - MIN_SIZE);
	if (dir.includes('s')) B = Math.max(Math.min(orig.h + ldy, F.y + F.h), T + MIN_SIZE);
	const crop = { l: r4((L - F.x) / F.w), t: r4((T - F.y) / F.h), r: r4((F.x + F.w - R) / F.w), b: r4((F.y + F.h - B) / F.h) };
	const w = R - L;
	const h = B - T;
	// New center offset in the local frame, rotated back into slide coordinates.
	const ox = (L + R) / 2 - orig.w / 2;
	const oy = (T + B) / 2 - orig.h / 2;
	const th = (orig.rot * Math.PI) / 180;
	const cx = orig.x + orig.w / 2 + ox * Math.cos(th) - oy * Math.sin(th);
	const cy = orig.y + orig.h / 2 + ox * Math.sin(th) + oy * Math.cos(th);
	return { x: Math.round(cx - w / 2), y: Math.round(cy - h / 2), w: Math.round(w), h: Math.round(h), crop: crop.l || crop.t || crop.r || crop.b ? crop : undefined };
}

/** Removes the crop: the element grows back to the whole picture (same place for the picture). */
export function resetCrop(el: ImageEl): Pick<ImageEl, 'x' | 'y' | 'w' | 'h' | 'crop'> {
	const F = fullRect(el);
	const th = (el.rot * Math.PI) / 180;
	const ox = F.x + F.w / 2 - el.w / 2;
	const oy = F.y + F.h / 2 - el.h / 2;
	const cx = el.x + el.w / 2 + ox * Math.cos(th) - oy * Math.sin(th);
	const cy = el.y + el.h / 2 + ox * Math.sin(th) + oy * Math.cos(th);
	return { x: Math.round(cx - F.w / 2), y: Math.round(cy - F.h / 2), w: Math.round(F.w), h: Math.round(F.h), crop: undefined };
}

/** CSS filter + opacity of the picture adjustments (brightness/contrast in -1..1, transparency 0..1). */
export function imageAdjustCss(el: Pick<ImageEl, 'brightness' | 'contrast' | 'transparency'>): string {
	const f: string[] = [];
	if (el.brightness) f.push(`brightness(${r4(1 + el.brightness)})`);
	if (el.contrast) f.push(`contrast(${r4(1 + el.contrast)})`);
	return `${f.length ? `filter:${f.join(' ')};` : ''}${el.transparency ? `opacity:${r4(1 - el.transparency)};` : ''}`;
}
