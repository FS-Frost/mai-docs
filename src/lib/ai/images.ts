// Images the user attaches to an assistant message: limits, downscaling (browser) and Gemini parts. The file's own
// images are never sent — only these.
import type { Part } from './gemini.ts';

export const MAX_IMAGES = 4;
export const MAX_SIDE = 1600;

/** An attached image as stored in the chat (base64 without the data: prefix). */
export type ChatImage = { mimeType: string; data: string; w: number; h: number; name?: string };

/** Size that fits in max×max keeping the aspect ratio (never enlarged). */
export function fitSize(w: number, h: number, max = MAX_SIDE): { w: number; h: number } {
	const k = Math.min(1, max / Math.max(w, h));
	return { w: Math.max(1, Math.round(w * k)), h: Math.max(1, Math.round(h * k)) };
}

/** How many of `incoming` images still fit next to `current` ones. */
export const room = (current: number, incoming: number, max = MAX_IMAGES) => Math.max(0, Math.min(incoming, max - current));

export const isImageFile = (f: { type: string }) => /^image\/(png|jpeg|webp|gif|bmp)$/i.test(f.type);

export const imageParts = (images: ChatImage[] | undefined): Part[] => (images ?? []).map((i) => ({ inlineData: { mimeType: i.mimeType, data: i.data } }));

export const imageUrl = (i: ChatImage) => `data:${i.mimeType};base64,${i.data}`;

/**
 * Browser only: decodes a picture, downscales it to MAX_SIDE and encodes it as JPEG (PNG when it has transparent
 * pixels, so screenshots of UI keep their look). Throws when the file is not a readable image.
 */
export async function prepareImage(file: Blob, name?: string): Promise<ChatImage> {
	const bmp = await createImageBitmap(file);
	const { w, h } = fitSize(bmp.width, bmp.height);
	const canvas = document.createElement('canvas');
	canvas.width = w;
	canvas.height = h;
	const ctx = canvas.getContext('2d')!;
	ctx.drawImage(bmp, 0, 0, w, h);
	bmp.close();
	let alpha = false;
	if (file.type !== 'image/jpeg') {
		const px = ctx.getImageData(0, 0, w, h).data;
		for (let i = 3; i < px.length; i += 4 * 7)
			if (px[i] < 250) {
				alpha = true;
				break;
			}
	}
	const mimeType = alpha ? 'image/png' : 'image/jpeg';
	const url = canvas.toDataURL(mimeType, 0.85);
	return { mimeType, data: url.slice(url.indexOf(',') + 1), w, h, ...(name ? { name } : {}) };
}
