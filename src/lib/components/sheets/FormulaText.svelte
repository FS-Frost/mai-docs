<script lang="ts">
	// The formula text with its references colored, drawn under a textarea whose own text is transparent (the
	// textarea keeps the caret, selection, IME and clipboard). The parent gives both the same box and font.
	import { highlightFormula } from '../../sheets/formula/highlight.ts';

	/** prose: free text (assistant chat) — references colored without a leading "=". */
	let { text, prose = false, class: cls = '', style = '' }: { text: string; prose?: boolean; class?: string; style?: string } = $props();
	const segs = $derived(highlightFormula(text, prose).segs);
</script>

<div class={cls} {style} aria-hidden="true">{#each segs as s, i (i)}{#if s.color}<span style="color:{s.color}">{s.text}</span>{:else}{s.text}{/if}{/each}{text.endsWith('\n') ? ' ' : ''}</div>
