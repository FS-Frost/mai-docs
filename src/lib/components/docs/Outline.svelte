<script lang="ts">
	// Document outline (Google Docs' side panel): the headings, indented by level; click = go to the heading.
	import type { Editor } from '@tiptap/core';
	import { headingsOf } from '../../docs/structure.ts';
	import { t } from '../../i18n/index.svelte.ts';
	import Icon from '../Icon.svelte';

	let { editor, ver, onclose }: { editor: Editor; ver: number; onclose: () => void } = $props();

	const heads = $derived.by(() => {
		void ver;
		return headingsOf(editor.state.doc);
	});
	/** The heading the cursor is under (last one starting before the selection). */
	const current = $derived.by(() => {
		void ver;
		const at = editor.state.selection.from;
		let i = -1;
		for (let k = 0; k < heads.length && heads[k].pos < at; k++) i = k;
		return i;
	});

	function go(pos: number) {
		editor.chain().focus().setTextSelection(pos + 1).run();
		(editor.view.nodeDOM(pos) as HTMLElement | null)?.scrollIntoView({ block: 'start', behavior: 'smooth' });
	}
</script>

<aside class="no-print flex w-60 shrink-0 flex-col border-r border-line bg-surface max-md:absolute max-md:inset-y-0 max-md:left-0 max-md:z-30 max-md:shadow-xl" aria-label={t().doc.outline}>
	<div class="flex items-center gap-1 px-3 py-2">
		<h2 class="flex-1 text-sm font-medium">{t().doc.outline}</h2>
		<button class="tb" title={t().common.close} aria-label={t().common.close} onclick={onclose}><Icon name="x" size={16} /></button>
	</div>
	<nav class="min-h-0 flex-1 overflow-y-auto px-2 pb-3">
		{#if !heads.length}
			<p class="px-2 text-xs leading-snug text-faint">{t().doc.outlineEmpty}</p>
		{/if}
		{#each heads as h, i (h.pos)}
			<button
				class="block w-full truncate rounded-md py-1 pr-2 text-left text-sm hover:bg-surface-2 {i === current ? 'bg-accent-soft font-medium text-accent' : h.level === 1 ? 'text-fg' : 'text-muted'}"
				style="padding-left:{0.5 + (h.level - 1) * 0.85}rem"
				title={h.text}
				onclick={() => go(h.pos)}>{h.text || '…'}</button
			>
		{/each}
	</nav>
</aside>
