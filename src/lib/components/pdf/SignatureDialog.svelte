<script lang="ts">
	// Signature as a picture (not a certificate signature): drawn with mouse/finger/pen or typed in a script font.
	// Returns a PNG with a transparent background, trimmed to the ink.
	import { onMount } from 'svelte';
	import { t } from '../../i18n/index.svelte.ts';
	import Icon from '../Icon.svelte';

	let { oninsert, onclose }: { oninsert: (png: Blob, aspect: number) => void; onclose: () => void } = $props();

	let mode = $state<'draw' | 'type'>('draw');
	let name = $state('');
	let canvas = $state<HTMLCanvasElement>();
	let empty = $state(true);
	const W = 520;
	const H = 180;
	let last: { x: number; y: number } | null = null;

	onMount(() => clear());

	function ctx() {
		const c = canvas!.getContext('2d')!;
		c.lineCap = 'round';
		c.lineJoin = 'round';
		c.lineWidth = 2.6;
		c.strokeStyle = '#1b2a6b';
		return c;
	}
	function clear() {
		if (!canvas) return;
		canvas.width = W * 2;
		canvas.height = H * 2;
		canvas.getContext('2d')!.setTransform(2, 0, 0, 2, 0, 0);
		empty = true;
	}
	const pos = (e: PointerEvent) => {
		const r = canvas!.getBoundingClientRect();
		return { x: ((e.clientX - r.left) / r.width) * W, y: ((e.clientY - r.top) / r.height) * H };
	};
	function down(e: PointerEvent) {
		canvas!.setPointerCapture(e.pointerId);
		last = pos(e);
	}
	function move(e: PointerEvent) {
		if (!last) return;
		const p = pos(e);
		const c = ctx();
		c.beginPath();
		c.moveTo(last.x, last.y);
		c.lineTo(p.x, p.y);
		c.stroke();
		last = p;
		empty = false;
	}

	/** Canvas trimmed to its non-transparent pixels. */
	function trimmed(src: HTMLCanvasElement): HTMLCanvasElement {
		const c = src.getContext('2d')!;
		const { data, width, height } = c.getImageData(0, 0, src.width, src.height);
		let x1 = width,
			y1 = height,
			x2 = 0,
			y2 = 0;
		for (let y = 0; y < height; y++)
			for (let x = 0; x < width; x++)
				if (data[(y * width + x) * 4 + 3] > 8) {
					if (x < x1) x1 = x;
					if (x > x2) x2 = x;
					if (y < y1) y1 = y;
					if (y > y2) y2 = y;
				}
		if (x2 < x1) return src;
		const pad = 8;
		const out = document.createElement('canvas');
		out.width = x2 - x1 + pad * 2;
		out.height = y2 - y1 + pad * 2;
		out.getContext('2d')!.drawImage(src, x1 - pad, y1 - pad, out.width, out.height, 0, 0, out.width, out.height);
		return out;
	}

	async function insert() {
		let src: HTMLCanvasElement;
		if (mode === 'type') {
			src = document.createElement('canvas');
			src.width = W * 2;
			src.height = H * 2;
			const c = src.getContext('2d')!;
			c.font = `italic 96px 'Segoe Script', 'Brush Script MT', 'Lucida Handwriting', cursive`;
			c.fillStyle = '#1b2a6b';
			c.textBaseline = 'middle';
			c.fillText(name.trim(), 24, H);
		} else src = canvas!;
		const out = trimmed(src);
		const blob = await new Promise<Blob | null>((r) => out.toBlob(r, 'image/png'));
		if (blob) oninsert(blob, out.width / out.height);
	}

	const canInsert = $derived(mode === 'draw' ? !empty : !!name.trim());
</script>

<svelte:window onkeydown={(e) => e.key === 'Escape' && onclose()} />

<div class="fixed inset-0 z-50 grid place-items-center bg-black/40 p-4" role="presentation" onclick={(e) => e.target === e.currentTarget && onclose()}>
	<div class="w-full max-w-xl rounded-xl border border-line bg-surface p-4 shadow-2xl" role="dialog" aria-modal="true" aria-labelledby="sign-title">
		<div class="mb-3 flex items-center gap-2">
			<h2 id="sign-title" class="flex-1 font-semibold">{t().pdf.signTitle}</h2>
			<button class="tb" aria-label={t().common.close} onclick={onclose}><Icon name="x" /></button>
		</div>
		<div class="mb-3 flex gap-1" role="tablist">
			{#each (['draw', 'type'] as const) as m (m)}
				<button class="btn !py-1 {mode === m ? 'btn-primary' : ''}" role="tab" aria-selected={mode === m} onclick={() => (mode = m)}>{m === 'draw' ? t().pdf.signDraw : t().pdf.signType}</button>
			{/each}
		</div>
		{#if mode === 'draw'}
			<p class="mb-2 text-xs text-muted">{t().pdf.signHint}</p>
			<canvas bind:this={canvas} class="w-full touch-none rounded-lg border border-dashed border-line bg-white" style="aspect-ratio:{W}/{H}" onpointerdown={down} onpointermove={move} onpointerup={() => (last = null)} onpointercancel={() => (last = null)}></canvas>
			<button class="btn mt-2 !py-1" onclick={clear}>{t().pdf.signClear}</button>
		{:else}
			<input class="input w-full" placeholder={t().pdf.signName} aria-label={t().pdf.signName} bind:value={name} />
			<p class="mt-3 truncate rounded-lg border border-dashed border-line bg-white px-4 py-3 text-4xl text-[#1b2a6b]" style="font-family:'Segoe Script','Brush Script MT','Lucida Handwriting',cursive;font-style:italic">{name || ' '}</p>
		{/if}
		<div class="mt-4 flex justify-end gap-2">
			<button class="btn" onclick={onclose}>{t().common.cancel}</button>
			<button class="btn btn-primary" disabled={!canInsert} onclick={insert}>{t().pdf.signInsert}</button>
		</div>
	</div>
</div>
