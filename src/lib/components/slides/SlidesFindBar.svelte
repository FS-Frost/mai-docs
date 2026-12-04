<script lang="ts">
	// Find & replace across the deck (Ctrl+F / Ctrl+H): text boxes, shapes and table cells. A match is shown by
	// going to its slide and selecting the element (and the table cell). Replace all = one undo step.
	import { untrack } from 'svelte';
	import type { Deck } from '../../slides/deck.svelte.ts';
	import { findInDeck, replaceInDeck, type SlideMatch } from '../../slides/find.ts';
	import { t } from '../../i18n/index.svelte.ts';
	import { toast } from '../../client/toast.svelte.ts';
	import Icon from '../Icon.svelte';

	let { deck, replace = $bindable(false), onclose, readonly = false }: { deck: Deck; replace?: boolean; onclose: () => void; readonly?: boolean } = $props();

	let query = $state('');
	let replacement = $state('');
	let matchCase = $state(false);
	let wholeWord = $state(false);
	let index = $state(0);
	let input = $state<HTMLInputElement>();

	export function focus() {
		input?.focus();
		input?.select();
	}
	$effect(() => {
		queueMicrotask(focus);
	});

	const opts = $derived({ matchCase, wholeWord });
	const matches = $derived(findInDeck(deck.content, query, opts));
	const cur = $derived(matches.length ? Math.min(index, matches.length - 1) : -1);

	function show(m: SlideMatch | undefined) {
		if (!m) return;
		deck.stopEditing();
		deck.go(m.slide);
		deck.selection = [m.el];
		deck.cellSel = m.cell ? { r1: m.cell[0], c1: m.cell[1], r2: m.cell[0], c2: m.cell[1] } : null;
	}

	/** First match at or after the current slide when the query or options change (not when the deck does). */
	$effect(() => {
		const q = query;
		const o = { matchCase, wholeWord };
		untrack(() => {
			const all = findInDeck(deck.content, q, o);
			const i = all.findIndex((m) => m.slide >= deck.current);
			index = Math.max(0, i);
			if (all.length) show(all[index]);
		});
	});

	function step(d: 1 | -1) {
		if (!matches.length) return;
		index = (cur + d + matches.length) % matches.length;
		show(matches[index]);
	}

	function replaceOne() {
		const m = matches[cur];
		if (!m) return;
		const r = replaceInDeck(deck.content, query, replacement, opts, m);
		if (r.n) deck.commit(r.content);
		// The next match takes this index (or wraps around).
		const next = findInDeck(deck.content, query, opts);
		if (next.length) {
			index = cur % next.length;
			show(next[index]);
		}
	}

	function replaceAll() {
		const r = replaceInDeck(deck.content, query, replacement, opts);
		if (r.n) deck.commit(r.content);
		toast.success(t().doc.replaced(r.n));
	}

	function key(e: KeyboardEvent) {
		if (e.key === 'Enter') {
			e.preventDefault();
			step(e.shiftKey ? -1 : 1);
		} else if (e.key === 'Escape') {
			e.preventDefault();
			onclose();
		}
	}
</script>

<div class="no-print absolute top-2 right-3 z-30 w-[min(26rem,calc(100vw-1.5rem))] rounded-lg border border-line bg-surface p-2 shadow-xl" role="search">
	<div class="flex items-center gap-1">
		<input bind:this={input} class="input min-w-0 flex-1 !py-1" placeholder={t().doc.find} aria-label={t().doc.find} bind:value={query} onkeydown={key} />
		<span class="w-16 text-center text-xs whitespace-nowrap text-muted">
			{#if query}{matches.length ? t().doc.matchesOf(cur + 1, matches.length) : t().doc.noMatches}{/if}
		</span>
		<button class="tb" title={t().doc.previous} aria-label={t().doc.previous} disabled={!matches.length} onclick={() => step(-1)}><Icon name="chevronUp" size={16} /></button>
		<button class="tb" title={t().doc.next} aria-label={t().doc.next} disabled={!matches.length} onclick={() => step(1)}><Icon name="chevronDown" size={16} /></button>
		{#if !readonly}
			<button class="tb" title={t().doc.findReplace} aria-label={t().doc.findReplace} aria-pressed={replace} onclick={() => (replace = !replace)}><Icon name="rename" size={16} /></button>
		{/if}
		<button class="tb" title={t().common.close} aria-label={t().common.close} onclick={onclose}><Icon name="x" size={16} /></button>
	</div>
	<div class="mt-1.5 flex gap-3 px-1 text-xs text-muted">
		<label class="flex items-center gap-1"><input type="checkbox" bind:checked={matchCase} />{t().doc.matchCase}</label>
		<label class="flex items-center gap-1"><input type="checkbox" bind:checked={wholeWord} />{t().doc.wholeWord}</label>
	</div>
	{#if replace && !readonly}
		<div class="mt-1.5 flex items-center gap-1">
			<input class="input min-w-0 flex-1 !py-1" placeholder={t().doc.replaceWith} aria-label={t().doc.replaceWith} bind:value={replacement} onkeydown={(e) => e.key === 'Escape' && onclose()} />
			<button class="btn !px-2 !py-1 text-xs" disabled={!matches.length} onclick={replaceOne}>{t().doc.replace}</button>
			<button class="btn !px-2 !py-1 text-xs" disabled={!matches.length} onclick={replaceAll}>{t().doc.replaceAll}</button>
		</div>
	{/if}
</div>
