<script lang="ts">
	// Full-size view of the images attached to one chat message (sent or still in the composer).
	// × / Esc / click outside close it and give focus back; ←/→ and the side buttons move between the images.
	import { onDestroy, onMount } from 'svelte';
	import { imageUrl, type ChatImage } from '../../ai/images.ts';
	import { t } from '../../i18n/index.svelte.ts';
	import Icon from '../Icon.svelte';

	let { images, index = 0, onclose }: { images: ChatImage[]; index?: number; onclose: () => void } = $props();

	// svelte-ignore state_referenced_locally
	let i = $state(Math.min(Math.max(0, index), images.length - 1));
	const img = $derived(images[i]);
	const many = $derived(images.length > 1);
	let closeBtn = $state<HTMLButtonElement>();
	const opener = document.activeElement as HTMLElement | null;

	onMount(() => closeBtn?.focus());
	onDestroy(() => opener?.isConnected && opener.focus({ preventScroll: true }));

	const go = (d: number) => (i = (i + d + images.length) % images.length);

	function onkey(e: KeyboardEvent) {
		// Capture phase + stop: the editor pages also react to Esc and arrows.
		if (e.key === 'Escape') onclose();
		else if (e.key === 'ArrowLeft' && many) go(-1);
		else if (e.key === 'ArrowRight' && many) go(1);
		else if (e.key === 'Tab') {
			// Keep focus inside the viewer.
			const els = [...(document.querySelectorAll<HTMLElement>('[data-image-viewer] button'))];
			if (!els.length) return;
			const k = els.indexOf(document.activeElement as HTMLElement);
			els[(k + (e.shiftKey ? -1 : 1) + els.length) % els.length].focus();
		} else return;
		e.preventDefault();
		e.stopPropagation();
	}
</script>

<svelte:window onkeydowncapture={onkey} />

{#if img}
	<div class="fixed inset-0 z-[85] flex flex-col bg-black/80 text-white" role="dialog" aria-modal="true" aria-label={t().ai.images.viewer} tabindex="-1" data-image-viewer onclick={(e) => e.target === e.currentTarget && onclose()} onkeydown={() => {}}>
		<div class="flex items-center gap-3 px-4 py-2 text-sm">
			<span class="min-w-0 flex-1 truncate" title={img.name}>{img.name ?? t().ai.images.title}</span>
			<span class="text-white/70 tabular-nums" data-viewer-count>{#if many}{`${t().ai.images.count(i + 1, images.length)} · `}{/if}{img.w} × {img.h}</span>
			<button bind:this={closeBtn} class="grid size-9 place-items-center rounded-full hover:bg-white/15 focus-visible:outline-2 focus-visible:outline-white" title={t().ai.images.close} aria-label={t().ai.images.close} onclick={onclose}><Icon name="x" size={20} /></button>
		</div>
		<div class="relative flex min-h-0 flex-1 items-center justify-center px-4 pb-4" role="presentation" onclick={(e) => e.target === e.currentTarget && onclose()}>
			<img src={imageUrl(img)} alt={img.name ?? ''} class="max-h-full max-w-full rounded object-contain shadow-2xl" />
			{#if many}
				<button class="absolute top-1/2 left-3 grid size-11 -translate-y-1/2 place-items-center rounded-full bg-black/50 hover:bg-black/70 focus-visible:outline-2 focus-visible:outline-white" title={t().ai.images.prev} aria-label={t().ai.images.prev} onclick={() => go(-1)} data-viewer-prev><Icon name="chevronLeft" size={22} /></button>
				<button class="absolute top-1/2 right-3 grid size-11 -translate-y-1/2 place-items-center rounded-full bg-black/50 hover:bg-black/70 focus-visible:outline-2 focus-visible:outline-white" title={t().ai.images.next} aria-label={t().ai.images.next} onclick={() => go(1)} data-viewer-next><Icon name="chevronRight" size={22} /></button>
			{/if}
		</div>
	</div>
{/if}
