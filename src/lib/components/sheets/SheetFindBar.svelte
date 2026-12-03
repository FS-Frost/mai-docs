<script lang="ts">
	// Find (Ctrl+F) and replace (Ctrl+H) in the spreadsheet, like Google Sheets. Enter / Shift+Enter = next / previous;
	// the match is selected in the grid (switching sheets when searching all of them). Replace all = one undo step.
	import { cellKey } from '../../sheets/addr.ts';
	import { findMatches, replacementInput, type CellText, type FindOpts } from '../../sheets/find.ts';
	import { editText } from '../../sheets/input.ts';
	import { styleOf } from '../../sheets/model.ts';
	import type { SheetView } from '../../sheets/view.svelte.ts';
	import { i18n, t } from '../../i18n/index.svelte.ts';
	import { toast } from '../../client/toast.svelte.ts';
	import Icon from '../Icon.svelte';

	let { view, replace = $bindable(false), readonly = false, onclose }: { view: SheetView; replace?: boolean; readonly?: boolean; onclose: () => void } = $props();

	let query = $state('');
	let replacement = $state('');
	let matchCase = $state(false);
	let wholeCell = $state(false);
	let inFormulas = $state(false);
	let allSheets = $state(false);
	let index = $state(-1);
	let input = $state<HTMLInputElement>();

	export function focus() {
		input?.focus();
		input?.select();
	}
	$effect(() => {
		queueMicrotask(focus);
	});

	const book = $derived(view.book);
	const txt: CellText = {
		shown: (sheetId, r, c) => {
			const s = book.sheet(sheetId);
			return s ? book.text(s, r, c) : '';
		},
		input: (cell) => editText(cell, i18n.locale, styleOf(book.wb, cell).numFmt)
	};
	const opts = $derived<FindOpts>({ query, matchCase, wholeCell, inFormulas, allSheets });
	const matches = $derived.by(() => {
		void book.rev;
		return findMatches(book.wb, book.active.id, opts, txt);
	});
	// New search → start before the first match at/after the cursor.
	$effect(() => {
		void opts;
		index = -1;
	});

	function go(i: number) {
		if (!matches.length) return;
		index = (i + matches.length) % matches.length;
		const m = matches[index];
		if (book.active.id !== m.sheetId) book.setActive(m.sheetId);
		view.select({ r: m.r, c: m.c });
		view.reveal++;
	}

	function step(dir: 1 | -1) {
		if (index < 0 && dir === 1) {
			// First Enter: the first match at or after the active cell (row-major) on this sheet.
			const { r, c } = view.active;
			const here = cellKey(r, c);
			const i = matches.findIndex((m) => m.sheetId === book.active.id && cellKey(m.r, m.c) >= here);
			return go(i < 0 ? 0 : i);
		}
		go(index + dir);
	}

	function replaceOne() {
		if (readonly || !matches.length) return;
		if (index < 0) return step(1);
		const m = matches[index];
		const s = book.sheet(m.sheetId);
		const next = s ? replacementInput(book.cell(s, m.r, m.c), opts, replacement, txt) : null;
		if (next !== null) book.setInput(m.sheetId, m.r, m.c, next);
		// The list shrinks when the cell no longer matches: stay on the same position.
		queueMicrotask(() => go(matchesStill(m) ? index + 1 : index));
	}
	const matchesStill = (m: { sheetId: string; r: number; c: number }) => matches.some((x) => x.sheetId === m.sheetId && x.r === m.r && x.c === m.c);

	function replaceAll() {
		if (readonly || !matches.length) return;
		let n = 0;
		book.group(book.active.id, () => {
			for (const m of matches) {
				const s = book.sheet(m.sheetId);
				const next = s ? replacementInput(book.cell(s, m.r, m.c), opts, replacement, txt) : null;
				if (next === null) continue;
				book.setInput(m.sheetId, m.r, m.c, next);
				n++;
			}
		});
		toast.success(t().doc.replaced(n));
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

<div class="no-print absolute top-2 right-3 z-40 w-[min(28rem,calc(100vw-1.5rem))] rounded-lg border border-line bg-surface p-2 shadow-xl" role="search">
	<div class="flex items-center gap-1">
		<input bind:this={input} class="input min-w-0 flex-1 !py-1" placeholder={t().doc.find} aria-label={t().doc.find} bind:value={query} onkeydown={key} />
		<span class="w-16 text-center text-xs whitespace-nowrap text-muted" aria-live="polite">
			{#if query}{matches.length ? t().doc.matchesOf(Math.max(1, index + 1), matches.length) : t().doc.noMatches}{/if}
		</span>
		<button class="tb" title={t().doc.previous} aria-label={t().doc.previous} disabled={!matches.length} onclick={() => step(-1)}><Icon name="chevronUp" size={16} /></button>
		<button class="tb" title={t().doc.next} aria-label={t().doc.next} disabled={!matches.length} onclick={() => step(1)}><Icon name="chevronDown" size={16} /></button>
		{#if !readonly}
			<button class="tb" title={t().doc.findReplace} aria-label={t().doc.findReplace} aria-pressed={replace} onclick={() => (replace = !replace)}><Icon name="rename" size={16} /></button>
		{/if}
		<button class="tb" title={t().common.close} aria-label={t().common.close} onclick={onclose}><Icon name="x" size={16} /></button>
	</div>
	<div class="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 px-1 text-xs text-muted">
		<label class="flex items-center gap-1"><input type="checkbox" bind:checked={matchCase} />{t().doc.matchCase}</label>
		<label class="flex items-center gap-1"><input type="checkbox" bind:checked={wholeCell} />{t().sheet.findWholeCell}</label>
		<label class="flex items-center gap-1"><input type="checkbox" bind:checked={allSheets} />{t().sheet.findAllSheets}</label>
		<label class="flex items-center gap-1"><input type="checkbox" bind:checked={inFormulas} />{t().sheet.findInFormulas}</label>
	</div>
	{#if replace && !readonly}
		<div class="mt-1.5 flex items-center gap-1">
			<input class="input min-w-0 flex-1 !py-1" placeholder={t().doc.replaceWith} aria-label={t().doc.replaceWith} bind:value={replacement} onkeydown={(e) => e.key === 'Escape' && onclose()} />
			<button class="btn !px-2 !py-1 text-xs" disabled={!matches.length} onclick={replaceOne}>{t().doc.replace}</button>
			<button class="btn !px-2 !py-1 text-xs" disabled={!matches.length} onclick={replaceAll}>{t().doc.replaceAll}</button>
		</div>
	{/if}
</div>
