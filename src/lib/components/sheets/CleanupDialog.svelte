<script lang="ts">
	// Data cleanup dialogs (Sheets style): remove duplicates (columns to compare + "data has header row") and
	// split text to columns (separator, detected by default).
	import { colName } from '../../sheets/addr.ts';
	import * as A from '../../sheets/actions.ts';
	import type { Separator } from '../../sheets/cleanup.ts';
	import type { SheetView } from '../../sheets/view.svelte.ts';
	import { t } from '../../i18n/index.svelte.ts';
	import { toast } from '../../client/toast.svelte.ts';
	import { untrack } from 'svelte';

	let { view, kind, onclose }: { view: SheetView; kind: 'dedupe' | 'split'; onclose: () => void } = $props();

	// Range and defaults are taken once, when the dialog opens.
	const g = untrack(() => A.cleanupRange(view));
	let header = $state(untrack(() => A.guessHeader(view)));
	const cols = Array.from({ length: g.c2 - g.c1 + 1 }, (_, i) => g.c1 + i);
	let picked = $state<number[]>([...cols]);
	let sep = $state<'auto' | ',' | ';' | '.' | ' ' | '\t' | 'custom'>('auto');
	let custom = $state('');

	const label = (c: number) => {
		const head = header ? view.book.text(view.sheet, g.r1, c) : '';
		return head ? `${colName(c)} · ${head}` : `${t().sheet.column} ${colName(c)}`;
	};

	function run() {
		if (kind === 'dedupe') {
			const n = A.removeDuplicates(view, picked, header);
			toast.success(n ? t().sheet.dupRemoved(n) : t().sheet.dupNone);
		} else {
			const s: Separator = sep === 'custom' ? { custom } : sep;
			const n = A.splitToColumns(view, s);
			if (!n) toast.info(t().sheet.splitNone);
		}
		onclose();
	}
</script>

<svelte:window onkeydown={(e) => e.key === 'Escape' && (e.preventDefault(), onclose())} />

<div class="fixed inset-0 z-[80] grid place-items-center bg-black/40 p-4" role="presentation" onmousedown={(e) => e.target === e.currentTarget && onclose()}>
	<div class="w-full max-w-sm" role="dialog" aria-modal="true" aria-labelledby="cleanup-title">
	<form
		class="rounded-xl border border-line bg-surface p-5 shadow-2xl"
		onsubmit={(e) => {
			e.preventDefault();
			run();
		}}
	>
		<h2 id="cleanup-title" class="mb-1 font-medium">{kind === 'dedupe' ? t().sheet.removeDuplicates : t().sheet.splitText}</h2>
		<p class="mb-3 text-xs text-muted">{t().sheet.cleanupRange(`${colName(g.c1)}${g.r1 + 1}:${colName(g.c2)}${g.r2 + 1}`)}</p>
		{#if kind === 'dedupe'}
			<label class="mb-2 flex items-center gap-2 text-sm"><input type="checkbox" bind:checked={header} />{t().sheet.hasHeader}</label>
			<p class="mb-1 text-xs text-muted">{t().sheet.dupColumns}</p>
			<div class="max-h-56 overflow-y-auto rounded border border-line p-1">
				<label class="flex items-center gap-2 px-1 py-0.5 text-sm font-medium">
					<input type="checkbox" checked={picked.length === cols.length} onchange={(e) => (picked = (e.currentTarget as HTMLInputElement).checked ? [...cols] : [])} />{t().sheet.selectAll}
				</label>
				{#each cols as c (c)}
					<label class="flex items-center gap-2 px-1 py-0.5 text-sm"><input type="checkbox" value={c} bind:group={picked} /><span class="truncate">{label(c)}</span></label>
				{/each}
			</div>
		{:else}
			<label class="mb-2 block text-sm">
				<span class="mb-1 block text-xs text-muted">{t().sheet.separator}</span>
				<select class="select w-full" bind:value={sep}>
					<option value="auto">{t().sheet.sepAuto}</option>
					<option value=",">{t().sheet.sepComma}</option>
					<option value=";">{t().sheet.sepSemicolon}</option>
					<option value=".">{t().sheet.sepPeriod}</option>
					<option value=" ">{t().sheet.sepSpace}</option>
					<option value={'\t'}>{t().sheet.sepTab}</option>
					<option value="custom">{t().sheet.sepCustom}</option>
				</select>
			</label>
			{#if sep === 'custom'}<input class="input mb-2 w-full" bind:value={custom} aria-label={t().sheet.sepCustom} />{/if}
			<p class="text-xs text-muted">{t().sheet.splitHint}</p>
		{/if}
		<div class="mt-4 flex justify-end gap-2">
			<button type="button" class="btn" onclick={onclose}>{t().common.cancel}</button>
			<button type="submit" class="btn btn-primary" disabled={kind === 'dedupe' ? !picked.length : sep === 'custom' && !custom}>{kind === 'dedupe' ? t().sheet.removeDuplicates : t().sheet.splitText}</button>
		</div>
	</form>
	</div>
</div>
