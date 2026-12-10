<script lang="ts">
	// Help topics as an accordion (decided 2026-12-10): one topic open at a time, the last open one remembered per
	// section (`mai.helpOpen`); while searching, every topic with matches is shown open. Used by HelpPanel and /help.
	import { openTopic, readOpen, saveOpen, type HelpContent, type HelpSection } from '../help/content.ts';
	import { t } from '../i18n/index.svelte.ts';
	import Icon from './Icon.svelte';

	let { section, content, searching = false, wide = false }: { section: HelpSection; content: HelpContent; searching?: boolean; wide?: boolean } = $props();

	let open = $state<string | null>(null);
	// Re-read when the section changes (the /help page switches tabs).
	$effect.pre(() => {
		open = openTopic(content, readOpen(section));
	});

	function toggle(id: string) {
		if (searching) return;
		open = open === id ? null : id;
		saveOpen(section, open);
	}

	const uid = $props.id();
</script>

{#if content.topics.length}
	<div class={wide ? 'divide-y divide-line overflow-hidden rounded-xl border border-line bg-surface' : 'divide-y divide-line border-y border-line'} data-help-topics>
		{#each content.topics as topic (topic.id)}
			{@const expanded = searching || open === topic.id}
			<section data-topic={topic.id}>
				<h3>
					<button
						class="flex w-full items-center gap-2 text-left font-medium hover:bg-surface-2 focus-visible:bg-surface-2 focus-visible:outline-none {wide ? 'px-4 py-3' : 'px-3 py-2'} {expanded ? 'text-fg' : 'text-muted'}"
						aria-expanded={expanded}
						aria-controls="{uid}-{topic.id}"
						disabled={searching}
						onclick={() => toggle(topic.id)}
					>
						<span class="transition-transform {expanded ? 'rotate-90' : ''}"><Icon name="chevronRight" size={14} /></span>
						<span class="flex-1">{topic.title}</span>
						{#if topic.id !== 'keys' && !expanded}<span class="text-xs text-faint">{topic.tasks.length}</span>{/if}
					</button>
				</h3>
				{#if expanded}
					<div id="{uid}-{topic.id}" class={wide ? 'px-4 pb-4 pl-10' : 'px-3 pb-3 pl-8'}>
						{#if topic.tasks.length}
							<dl class="space-y-2">
								{#each topic.tasks as task (task.title)}
									<div>
										<dt class="font-medium">{task.title}</dt>
										<dd class="text-muted">{task.how}</dd>
									</div>
								{/each}
							</dl>
						{/if}
						{#if topic.shortcuts.length}
							<dl class={wide ? 'grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5' : 'space-y-1.5'}>
								{#each topic.shortcuts as row (row.keys + row.text)}
									{#if wide}
										<dt><kbd class="rounded border border-line bg-surface-2 px-1.5 py-0.5 font-mono text-xs whitespace-nowrap">{row.keys}</kbd></dt>
										<dd class="text-muted">{row.text}</dd>
									{:else}
										<div>
											<dt><kbd class="rounded border border-line bg-surface-2 px-1.5 py-0.5 font-mono text-xs">{row.keys}</kbd></dt>
											<dd class="mt-0.5 text-muted">{row.text}</dd>
										</div>
									{/if}
								{/each}
							</dl>
						{/if}
					</div>
				{/if}
			</section>
		{/each}
	</div>
{:else}
	<p class="text-sm text-muted">{t().help.noResults}</p>
{/if}
