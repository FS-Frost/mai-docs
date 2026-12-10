<script lang="ts">
	// Full help: one tab per section (the same content as the in-editor help panel). The hash picks the tab
	// (/help#sheets), so each screen links to its own section.
	import { onMount } from 'svelte';
	import AppHeader from '#lib/components/AppHeader.svelte';
	import { filterHelp, helpContent, HELP_SECTIONS, modKey, type HelpSection } from '#lib/help/content.ts';
	import { t } from '#lib/i18n/index.svelte.ts';
	import HelpTopics from '#lib/components/HelpTopics.svelte';

	let section = $state<HelpSection>('general');
	let query = $state('');
	const mod = modKey();
	const content = $derived(filterHelp(helpContent(t(), section, mod), query));
	const fromHash = () => {
		const h = location.hash.slice(1) as HelpSection;
		if (HELP_SECTIONS.includes(h)) section = h;
	};
	onMount(fromHash);

	function pick(s: HelpSection) {
		section = s;
		history.replaceState(history.state, '', `#${s}`);
	}
</script>

<svelte:window onhashchange={fromHash} />

<AppHeader />

<main class="mx-auto max-w-3xl space-y-4 px-4 pt-6 pb-10" data-stable-gutter>
	<h1 class="text-xl font-semibold">{t().help.title}</h1>
	<div class="-mx-4 overflow-x-auto px-4">
		<div class="flex border-b border-line" role="tablist" aria-label={t().help.sections}>
			{#each HELP_SECTIONS as s (s)}
				<button
					role="tab"
					aria-selected={section === s}
					class="-mb-px border-b-2 px-3 py-2 text-sm whitespace-nowrap {section === s ? 'border-accent font-medium text-accent' : 'border-transparent text-muted hover:text-fg'}"
					onclick={() => pick(s)}>{helpContent(t(), s, mod).title}</button
				>
			{/each}
		</div>
	</div>
	<input class="input w-full" type="search" bind:value={query} placeholder={t().help.search} aria-label={t().help.search} />
	<div role="tabpanel" class="space-y-4">
		{#if content.intro && !query}<p class="text-sm text-muted">{content.intro}</p>{/if}
		<div class="text-sm"><HelpTopics {section} {content} searching={!!query.trim()} wide /></div>
	</div>
</main>
