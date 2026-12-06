<script lang="ts">
	// Print settings (Sheets style): what to print, paper, orientation, scale, gridlines, repeated frozen rows,
	// margins. "Print" opens the browser's print dialog, where "Save as PDF" makes the PDF.
	import { i18n, t } from '../../i18n/index.svelte.ts';
	import type { PaperSize, PrintOptions } from '../../sheets/print.ts';

	let { hasSelection, onprint, onpdf, onclose }: { hasSelection: boolean; onprint: (o: PrintOptions) => void; onpdf?: (o: PrintOptions) => void; onclose: () => void } = $props();

	let o = $state<PrintOptions>({ scope: 'sheet', paper: i18n.locale === 'es' ? 'A4' : 'Letter', landscape: false, fit: 'width', gridlines: false, repeatFrozen: true, margins: 'normal' });
	const PAPERS: PaperSize[] = ['A4', 'Letter', 'Legal'];
</script>

<svelte:window onkeydown={(e) => e.key === 'Escape' && (e.preventDefault(), onclose())} />

<div class="fixed inset-0 z-[80] grid place-items-center bg-black/40 p-4" role="presentation" onmousedown={(e) => e.target === e.currentTarget && onclose()}>
	<div class="w-full max-w-sm" role="dialog" aria-modal="true" aria-labelledby="print-title">
		<form
			class="space-y-3 rounded-xl border border-line bg-surface p-5 text-sm shadow-2xl"
			onsubmit={(e) => {
				e.preventDefault();
				onprint($state.snapshot(o) as PrintOptions);
			}}
		>
			<h2 id="print-title" class="font-medium">{t().print.title}</h2>
			<label class="block">
				<span class="mb-1 block text-xs text-muted">{t().print.scope}</span>
				<select class="select w-full" bind:value={o.scope}>
					<option value="sheet">{t().print.scopeSheet}</option>
					<option value="selection" disabled={!hasSelection}>{t().print.scopeSelection}</option>
					<option value="workbook">{t().print.scopeWorkbook}</option>
				</select>
			</label>
			<div class="grid grid-cols-2 gap-2">
				<label class="block">
					<span class="mb-1 block text-xs text-muted">{t().print.paper}</span>
					<select class="select w-full" bind:value={o.paper}>{#each PAPERS as p (p)}<option value={p}>{p}</option>{/each}</select>
				</label>
				<label class="block">
					<span class="mb-1 block text-xs text-muted">{t().print.orientation}</span>
					<select class="select w-full" value={o.landscape ? 'l' : 'p'} onchange={(e) => (o.landscape = (e.currentTarget as HTMLSelectElement).value === 'l')}>
						<option value="p">{t().doc.portrait}</option>
						<option value="l">{t().doc.landscape}</option>
					</select>
				</label>
			</div>
			<div class="grid grid-cols-2 gap-2">
				<label class="block">
					<span class="mb-1 block text-xs text-muted">{t().print.scale}</span>
					<select class="select w-full" bind:value={o.fit}>
						<option value="actual">{t().print.fitActual}</option>
						<option value="width">{t().print.fitWidth}</option>
						<option value="page">{t().print.fitPage}</option>
					</select>
				</label>
				<label class="block">
					<span class="mb-1 block text-xs text-muted">{t().print.margins}</span>
					<select class="select w-full" bind:value={o.margins}>
						<option value="normal">{t().print.marginNormal}</option>
						<option value="narrow">{t().print.marginNarrow}</option>
						<option value="wide">{t().print.marginWide}</option>
					</select>
				</label>
			</div>
			<label class="flex items-center gap-2"><input type="checkbox" bind:checked={o.gridlines} />{t().print.gridlines}</label>
			<label class="flex items-center gap-2"><input type="checkbox" bind:checked={o.repeatFrozen} />{t().print.repeatFrozen}</label>
			<p class="text-xs text-muted">{t().print.hint}</p>
			<div class="flex justify-end gap-2 pt-1">
				<button type="button" class="btn" onclick={onclose}>{t().common.cancel}</button>
				{#if onpdf}<button type="button" class="btn" onclick={() => onpdf($state.snapshot(o) as PrintOptions)}>{t().file.pdfDownload}</button>{/if}
				<button type="submit" class="btn btn-primary">{t().print.print}</button>
			</div>
		</form>
	</div>
</div>
