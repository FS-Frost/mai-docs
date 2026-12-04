<script lang="ts">
	// "New from template": gallery grouped by kind (document, spreadsheet, presentation); a click creates the file.
	import { i18n, t } from '../../i18n/index.svelte.ts';
	import { templatesOf, type TemplateKind } from '../../files/templates.ts';
	import Icon from '../Icon.svelte';

	let { onpick, onclose }: { onpick: (id: string) => void; onclose: () => void } = $props();
	let tab = $state<TemplateKind>('doc');
	const es = $derived(i18n.locale === 'es');
	const KIND_CLASS = { doc: 'bg-doc/12 text-doc', sheet: 'bg-sheet/12 text-sheet', slides: 'bg-slides/12 text-slides' } as const;
</script>

<svelte:window onkeydown={(e) => e.key === 'Escape' && (e.preventDefault(), onclose())} />

<div class="fixed inset-0 z-[80] grid place-items-center bg-black/40 p-4" role="presentation" onmousedown={(e) => e.target === e.currentTarget && onclose()}>
	<div class="flex max-h-[85vh] w-full max-w-2xl flex-col rounded-xl border border-line bg-surface shadow-2xl" role="dialog" aria-modal="true" aria-labelledby="tpl-title">
		<div class="flex items-center gap-2 border-b border-line px-4 py-3">
			<h2 id="tpl-title" class="flex-1 font-medium">{t().library.templates}</h2>
			<button class="tb" aria-label={t().common.close} title={t().common.close} onclick={onclose}><Icon name="x" size={16} /></button>
		</div>
		<div class="flex gap-1 border-b border-line px-4 py-2" role="tablist">
			{#each ['doc', 'sheet', 'slides'] as const as k (k)}
				<button role="tab" aria-selected={tab === k} class="rounded-md px-3 py-1 text-sm {tab === k ? 'bg-accent-soft font-medium text-accent' : 'text-muted hover:text-fg'}" onclick={() => (tab = k)}>{t().kind[k]}</button>
			{/each}
		</div>
		<div class="grid min-h-0 grid-cols-1 gap-3 overflow-y-auto p-4 sm:grid-cols-2">
			{#each templatesOf(tab) as tpl (tpl.id)}
				<button class="flex items-start gap-3 rounded-xl border border-line p-3 text-left hover:border-accent hover:shadow-md" onclick={() => onpick(tpl.id)}>
					<span class="grid size-10 shrink-0 place-items-center rounded-lg {KIND_CLASS[tab]}"><Icon name={tab} size={22} /></span>
					<span class="min-w-0">
						<span class="block font-medium">{tpl.name(es)}</span>
						<span class="block text-xs text-muted">{tpl.desc(es)}</span>
					</span>
				</button>
			{/each}
		</div>
	</div>
</div>
