<script lang="ts">
	// In-editor help: shortcuts and "how to" tasks of the open editor, with search. Opened with the "?" button or Ctrl+/.
	import { withBase } from '../client/base.ts';
	import { filterHelp, helpContent, modKey, type HelpSection } from '../help/content.ts';
	import { t } from '../i18n/index.svelte.ts';
	import Icon from './Icon.svelte';

	let { section, onclose }: { section: HelpSection; onclose: () => void } = $props();

	let query = $state('');
	let input = $state<HTMLInputElement>();
	const content = $derived(filterHelp(helpContent(t(), section, modKey()), query));

	$effect(() => {
		input?.focus();
	});
</script>

<aside class="no-print flex w-80 shrink-0 flex-col border-l border-line bg-surface" aria-label={t().help.panelTitle(content.title)}>
	<div class="flex items-center gap-1 border-b border-line px-3 py-2">
		<Icon name="help" size={16} />
		<h2 class="flex-1 truncate text-sm font-semibold">{t().help.panelTitle(content.title)}</h2>
		<button class="tb" aria-label={t().common.close} title="{t().common.close} (Esc)" onclick={onclose}><Icon name="x" size={16} /></button>
	</div>
	<div class="border-b border-line p-2">
		<input
			bind:this={input}
			bind:value={query}
			class="input w-full !py-1 text-sm"
			type="search"
			placeholder={t().help.search}
			aria-label={t().help.search}
			onkeydown={(e) => {
				if (e.key === 'Escape') {
					e.preventDefault();
					e.stopPropagation();
					if (query) query = '';
					else onclose();
				}
			}}
		/>
	</div>
	<div class="min-h-0 flex-1 space-y-4 overflow-y-auto p-3 text-sm">
		{#if content.tasks.length}
			<section>
				<h3 class="mb-1.5 text-xs font-semibold tracking-wide text-faint uppercase">{t().help.howTo}</h3>
				<ul class="space-y-2">
					{#each content.tasks as task (task.title)}
						<li>
							<p class="font-medium">{task.title}</p>
							<p class="text-muted">{task.how}</p>
						</li>
					{/each}
				</ul>
			</section>
		{/if}
		{#if content.shortcuts.length}
			<section>
				<h3 class="mb-1.5 text-xs font-semibold tracking-wide text-faint uppercase">{t().help.shortcuts}</h3>
				<dl class="space-y-1.5">
					{#each content.shortcuts as row (row.keys + row.text)}
						<div>
							<dt><kbd class="rounded border border-line bg-surface-2 px-1.5 py-0.5 font-mono text-xs">{row.keys}</kbd></dt>
							<dd class="mt-0.5 text-muted">{row.text}</dd>
						</div>
					{/each}
				</dl>
			</section>
		{/if}
		{#if !content.tasks.length && !content.shortcuts.length}
			<p class="text-muted">{t().help.noResults}</p>
		{/if}
	</div>
	<div class="border-t border-line px-3 py-2 text-sm">
		<a class="text-accent hover:underline" href={withBase(`/help#${section}`)} target="_blank" rel="noopener">{t().help.allHelp}</a>
	</div>
</aside>
