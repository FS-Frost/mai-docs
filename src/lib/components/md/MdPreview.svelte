<script lang="ts">
	// Rendered Markdown (sanitized HTML). Block elements carry data-line, used to keep it scrolled in step with the
	// source: lineAtTop() / scrollToLine() interpolate between the blocks around a source line.
	import { MD_CSS } from '../../md/styles.ts';

	let { html, onscroll }: { html: string; onscroll?: () => void } = $props();
	let el = $state<HTMLDivElement>();

	function blocks(): { line: number; top: number }[] {
		if (!el) return [];
		const base = el.getBoundingClientRect().top - el.scrollTop;
		return [...el.querySelectorAll<HTMLElement>('[data-line]')].map((b) => ({ line: Number(b.dataset.line), top: b.getBoundingClientRect().top - base })).sort((a, b) => a.line - b.line);
	}

	/** Source line (fractional) shown at the top of the preview. */
	export function lineAtTop(): number {
		if (!el) return 0;
		const y = el.scrollTop;
		const bs = blocks();
		if (!bs.length || y <= 0) return 0;
		let i = bs.findIndex((b) => b.top > y) - 1;
		if (i < -1) i = bs.length - 1;
		if (i < 0) return 0;
		const a = bs[i];
		const b = bs[i + 1];
		if (!b) return a.line;
		return a.line + ((y - a.top) / Math.max(1, b.top - a.top)) * (b.line - a.line);
	}

	/** Scrolls so that source line `line` is at the top. */
	export function scrollToLine(line: number) {
		if (!el) return;
		const bs = blocks();
		if (!bs.length) return;
		let i = -1;
		for (let k = 0; k < bs.length && bs[k].line <= line; k++) i = k;
		if (i < 0) {
			el.scrollTop = 0;
			return;
		}
		const a = bs[i];
		const b = bs[i + 1];
		el.scrollTop = b ? a.top + ((line - a.line) / Math.max(1, b.line - a.line)) * (b.top - a.top) : a.top;
	}

	export const element = () => el;
</script>

<svelte:head>
	{@html `<style id="mai-md-css">${MD_CSS}</style>`}
</svelte:head>

<div bind:this={el} class="md-preview h-full min-h-0 overflow-auto bg-surface" onscroll={() => onscroll?.()} data-md-preview>
	<article class="md-body mx-auto max-w-[860px] px-6 py-6 sm:px-8">{@html html}</article>
</div>
