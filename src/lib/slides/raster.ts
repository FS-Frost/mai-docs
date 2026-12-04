// DOM → PNG for slide export (browser only). The rendered slide is cloned into an SVG <foreignObject> with the
// page's CSS, blob: URLs are inlined as data: URLs and canvases (charts) become images, then the SVG is drawn on a
// canvas. Same-origin data only, so the canvas is not tainted.

async function toDataUrl(url: string): Promise<string> {
	try {
		const blob = await (await fetch(url)).blob();
		return await new Promise((res, rej) => {
			const r = new FileReader();
			r.onload = () => res(String(r.result));
			r.onerror = rej;
			r.readAsDataURL(blob);
		});
	} catch {
		return url;
	}
}

function pageCss(): string {
	const out: string[] = [];
	for (const sheet of [...document.styleSheets]) {
		try {
			for (const r of [...sheet.cssRules]) out.push(r.cssText);
		} catch {
			/* cross-origin sheet */
		}
	}
	return out.join('\n');
}

/** Renders `node` (laid out at w×h CSS px) to a PNG of (w·scale)×(h·scale). */
export async function rasterize(node: HTMLElement, w: number, h: number, scale = 1, background = '#ffffff'): Promise<Blob> {
	const clone = node.cloneNode(true) as HTMLElement;
	// Canvases (Chart.js) → images.
	const srcCanvases = [...node.querySelectorAll('canvas')];
	[...clone.querySelectorAll('canvas')].forEach((c, i) => {
		const img = document.createElement('img');
		try {
			img.src = srcCanvases[i].toDataURL('image/png');
		} catch {
			/* tainted */
		}
		img.setAttribute('style', c.getAttribute('style') ?? '');
		img.style.width = `${srcCanvases[i].clientWidth}px`;
		img.style.height = `${srcCanvases[i].clientHeight}px`;
		c.replaceWith(img);
	});
	// Videos → their poster (or nothing).
	for (const v of [...clone.querySelectorAll('video')]) {
		const img = document.createElement('img');
		if (v.poster) img.src = v.poster;
		img.setAttribute('class', v.getAttribute('class') ?? '');
		v.replaceWith(img);
	}
	// blob: URLs in src/href and inline styles.
	const urls = new Map<string, string>();
	const html0 = clone.outerHTML;
	for (const m of html0.matchAll(/blob:[^"')\s&]+/g)) urls.set(m[0], '');
	await Promise.all([...urls.keys()].map(async (u) => urls.set(u, await toDataUrl(u))));
	let html = new XMLSerializer().serializeToString(clone);
	for (const [u, d] of urls) html = html.split(u).join(d);
	const css = pageCss().replace(/<\/style/gi, '<\\/style');
	const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><foreignObject x="0" y="0" width="${w}" height="${h}"><div xmlns="http://www.w3.org/1999/xhtml" style="width:${w}px;height:${h}px;overflow:hidden"><style>${css.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</style>${html}</div></foreignObject></svg>`;
	const img = new Image();
	img.decoding = 'sync';
	await new Promise<void>((res, rej) => {
		img.onload = () => res();
		img.onerror = () => rej(new Error('SVG render failed'));
		img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
	});
	const canvas = document.createElement('canvas');
	canvas.width = Math.round(w * scale);
	canvas.height = Math.round(h * scale);
	const ctx = canvas.getContext('2d')!;
	ctx.fillStyle = background;
	ctx.fillRect(0, 0, canvas.width, canvas.height);
	ctx.scale(scale, scale);
	ctx.drawImage(img, 0, 0, w, h);
	return await new Promise((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error('PNG encode failed'))), 'image/png'));
}
