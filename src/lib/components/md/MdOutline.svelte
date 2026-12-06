<script lang="ts">
	// Outline of a Markdown file: its headings; click jumps there (source and preview). The heading that contains
	// the caret is marked.
	import type { MdHeading } from '../../md/outline.ts';
	import { t } from '../../i18n/index.svelte.ts';
	import Icon from '../Icon.svelte';

	let { headings, current, onpick, onclose }: { headings: MdHeading[]; current: number; onpick: (h: MdHeading) => void; onclose: () => void } = $props();
	const active = $derived.by(() => {
		let a = -1;
		for (const [i, h] of headings.entries()) if (h.line <= current) a = i;
		return a;
	});
</script>

<aside class="no-print flex w-60 shrink-0 flex-col border-r border-line bg-surface" aria-label={t().doc.outline}>
	<div class="flex items-center gap-1 border-b border-line px-3 py-2">
		<Icon name="outline" size={16} />
		<h2 class="flex-1 text-sm font-semibold">{t().doc.outline}</h2>
		<button class="tb" aria-label={t().common.close} title={t().common.close} onclick={onclose}><Icon name="x" size={16} /></button>
	</div>
	<nav class="min-h-0 flex-1 overflow-y-auto p-2 text-sm">
		{#if !headings.length}
			<p class="px-2 py-1 text-muted">{t().md.noHeadings}</p>
		{:else}
			<ul>
				{#each headings as h, i (h.line)}
					<li>
						<button
							class="block w-full truncate rounded px-2 py-1 text-left hover:bg-surface-2 {i === active ? 'bg-accent-soft font-medium text-accent' : ''}"
							style="padding-left:{0.5 + (h.level - 1) * 0.85}rem"
							title={h.text}
							onclick={() => onpick(h)}>{h.text || '—'}</button
						>
					</li>
				{/each}
			</ul>
		{/if}
	</nav>
</aside>
