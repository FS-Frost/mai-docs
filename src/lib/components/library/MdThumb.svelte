<script lang="ts">
	// Library grid thumbnail of a Markdown file: its first lines as plain text (headings in bold).
	import { getContent } from '../../storage/library.ts';
	import { previewLines, type MdContent } from '../../md/model.ts';
	import Icon from '../Icon.svelte';

	let { id, rev }: { id: string; rev: number } = $props();
	let lines = $state<{ text: string; head: boolean }[] | null>(null);

	$effect(() => {
		void rev;
		let alive = true;
		void getContent<MdContent>(id).then((c) => {
			if (!alive || !c) return;
			const heads = new Set(c.text.split(/\r?\n/).filter((l) => /^\s{0,3}#{1,6}\s/.test(l)).map((l) => l.replace(/^\s*#+\s+/, '').replace(/[*_`~]+/g, '').trim()));
			lines = previewLines(c.text, 7).map((text) => ({ text, head: heads.has(text) }));
		});
		return () => (alive = false);
	});
</script>

{#if lines?.length}
	<div class="absolute inset-0 overflow-hidden bg-surface px-3 py-2 text-[9px] leading-[1.35] text-muted" aria-hidden="true">
		{#each lines as l, i (i)}
			<p class="truncate {l.head ? 'text-[10px] font-semibold text-fg' : ''}">{l.text}</p>
		{/each}
	</div>
{:else}
	<span class="absolute inset-0 grid place-items-center"><span class="grid size-14 place-items-center rounded-xl bg-md/12 text-md"><Icon name="markdown" size={30} /></span></span>
{/if}
