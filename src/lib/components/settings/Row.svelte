<script lang="ts">
	// One settings option: label + description on the left, control on the right (stacked on narrow screens).
	// Put rows inside a card with `divide-y divide-line` for the thin separators.
	import type { Snippet } from 'svelte';

	let { label, hint, children, top = false }: { label: string; hint?: string; children?: Snippet; top?: boolean } = $props();
</script>

<div class="flex flex-col gap-2 px-4 py-3.5 sm:flex-row sm:justify-between sm:gap-6 {top ? 'sm:items-start' : 'sm:items-center'}">
	<div class="min-w-0 sm:max-w-[50%] sm:flex-1">
		<p class="text-sm font-medium">{label}</p>
		{#if hint}<p class="mt-0.5 text-xs text-muted">{hint}</p>{/if}
	</div>
	{#if children}<div class="flex min-w-0 flex-wrap items-center gap-2 sm:justify-end">{@render children()}</div>{/if}
</div>
