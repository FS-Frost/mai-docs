<script lang="ts">
	// Side panel of the PDF viewer (like Edge): the document outline (bookmarks) and page thumbnails, drawn lazily as
	// they scroll into view. Right click on a thumbnail rotates that page.
	import { t } from '../../i18n/index.svelte.ts';
	import Icon from '../Icon.svelte';
	import ContextMenu, { type MenuAt } from '../ContextMenu.svelte';

	type PDFDocumentProxy = import('pdfjs-dist').PDFDocumentProxy;
	type OutlineItem = { title: string; dest: unknown; items: OutlineItem[] };

	let { doc, current, onnav, ondest, onrotate, onclose }: { doc: PDFDocumentProxy; current: number; onnav: (page: number) => void; ondest: (dest: unknown) => void; onrotate: (page: number) => void; onclose: () => void } = $props();

	let tab = $state<'outline' | 'pages'>('pages');
	let outline = $state<OutlineItem[] | null>(null);
	let collapsed = $state(new Set<OutlineItem>());
	let list = $state<HTMLDivElement>();
	let menu = $state<{ at: MenuAt; page: number } | null>(null);

	$effect(() => {
		const d = doc;
		void d
			.getOutline()
			.then((o) => {
				outline = (o as OutlineItem[] | null) ?? [];
				if (outline.length && tab === 'pages' && !touched) tab = 'outline';
			})
			.catch(() => (outline = []));
	});
	let touched = false;

	// Thumbnails: rendered when visible (IntersectionObserver), at 120 px wide; redone when the document changes.
	const W = 120;
	function thumb(node: HTMLCanvasElement, page: number) {
		let done = false;
		const io = new IntersectionObserver((entries) => {
			if (done || !entries.some((e) => e.isIntersecting)) return;
			done = true;
			void doc.getPage(page).then(async (p) => {
				const vp0 = p.getViewport({ scale: 1 });
				const vp = p.getViewport({ scale: W / vp0.width });
				node.width = Math.round(vp.width * 2);
				node.height = Math.round(vp.height * 2);
				node.style.aspectRatio = `${vp.width} / ${vp.height}`;
				await p.render({ canvas: node, viewport: p.getViewport({ scale: (W / vp0.width) * 2 }) }).promise.catch(() => {});
			});
		});
		io.observe(node);
		return { destroy: () => io.disconnect() };
	}

	// Keep the current page's thumbnail in view.
	$effect(() => {
		void current;
		if (tab !== 'pages') return;
		list?.querySelector(`[data-thumb="${current}"]`)?.scrollIntoView({ block: 'nearest' });
	});
</script>

<aside class="no-print flex w-56 shrink-0 flex-col border-r border-line bg-surface" aria-label={t().pdf.sidebar}>
	<div class="flex items-center gap-1 border-b border-line px-2 py-1.5">
		<div class="flex flex-1 gap-1" role="tablist">
			{#each (['outline', 'pages'] as const) as k (k)}
				<button class="rounded px-2 py-1 text-xs font-medium {tab === k ? 'bg-accent-soft text-accent' : 'text-muted hover:bg-surface-2'}" role="tab" aria-selected={tab === k} onclick={() => ((tab = k), (touched = true))}>{k === 'outline' ? t().pdf.outline : t().pdf.thumbnails}</button>
			{/each}
		</div>
		<button class="tb !p-1" aria-label={t().common.close} title={t().common.close} onclick={onclose}><Icon name="x" size={16} /></button>
	</div>
	<div bind:this={list} class="min-h-0 flex-1 overflow-y-auto p-2 text-sm [scrollbar-width:thin]">
		{#if tab === 'outline'}
			{#if outline === null}
				<p class="p-2 text-xs text-muted">{t().common.loading}</p>
			{:else if !outline.length}
				<p class="p-2 text-xs text-muted">{t().pdf.noOutline}</p>
			{:else}
				{#snippet items(list: OutlineItem[], depth: number)}
					{#each list as it, i (i)}
						<div class="flex items-start" style="padding-left:{depth * 12}px">
							{#if it.items.length}
								<button class="tb !p-0.5" aria-label={collapsed.has(it) ? t().slides.expand : t().slides.collapse} onclick={() => (collapsed.has(it) ? collapsed.delete(it) : collapsed.add(it), (collapsed = new Set(collapsed)))}><Icon name={collapsed.has(it) ? 'chevronRight' : 'chevronDown'} size={14} /></button>
							{:else}<span class="w-5 shrink-0"></span>{/if}
							<button class="min-w-0 flex-1 rounded px-1 py-0.5 text-left text-xs hover:bg-surface-2" onclick={() => ondest(it.dest)}>{it.title}</button>
						</div>
						{#if it.items.length && !collapsed.has(it)}{@render items(it.items, depth + 1)}{/if}
					{/each}
				{/snippet}
				{@render items(outline, 0)}
			{/if}
		{:else}
			<ol class="space-y-3">
				{#each Array.from({ length: doc.numPages }, (_, i) => i + 1) as n (`${n}`)}
					<li data-thumb={n} class="flex flex-col items-center gap-1">
						{#key doc}
							<button
								class="block w-[120px] overflow-hidden rounded border-2 bg-white {n === current ? 'border-accent' : 'border-line hover:border-faint'}"
								aria-label={t().pdf.pageOf(n, doc.numPages)}
								aria-current={n === current}
								onclick={() => onnav(n)}
								oncontextmenu={(e) => {
									e.preventDefault();
									menu = { at: { x: e.clientX, y: e.clientY }, page: n };
								}}
							>
								<canvas use:thumb={n} class="block w-full" style="aspect-ratio:3/4"></canvas>
							</button>
						{/key}
						<span class="text-xs text-muted tabular-nums">{n}</span>
					</li>
				{/each}
			</ol>
		{/if}
	</div>
</aside>

<ContextMenu at={menu?.at ?? null} onclose={() => (menu = null)} label={t().pdf.thumbnails}>
	{#snippet children()}
		{@const page = menu?.page ?? 1}
		<button class="menu-item" onclick={() => ((menu = null), onrotate(page))}><Icon name="rotate" size={16} />{t().pdf.rotatePage}</button>
	{/snippet}
</ContextMenu>
