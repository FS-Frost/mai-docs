<script lang="ts">
	// Header & footer: text with {page} / {pages} tokens, alignment, "different first page".
	import { untrack } from 'svelte';
	import type { HeaderFooter, PageSetup } from '../../docs/model.ts';
	import { t } from '../../i18n/index.svelte.ts';
	import Icon, { type IconName } from '../Icon.svelte';

	let { page, onapply, onclose }: { page: PageSetup; onapply: (p: PageSetup) => void; onclose: () => void } = $props();

	const init = untrack(() => $state.snapshot(page) as PageSetup);
	let header = $state<HeaderFooter>(init.header ?? { text: '', align: 'left' });
	let footer = $state<HeaderFooter>(init.footer ?? { text: '', align: 'center' });
	let differentFirst = $state(!!init.differentFirst);
	const inputs: Record<'header' | 'footer', HTMLInputElement | undefined> = $state({ header: undefined, footer: undefined });

	const ALIGNS: { v: HeaderFooter['align']; icon: IconName; label: () => string }[] = [
		{ v: 'left', icon: 'alignLeft', label: () => t().doc.alignLeft },
		{ v: 'center', icon: 'alignCenter', label: () => t().doc.alignCenter },
		{ v: 'right', icon: 'alignRight', label: () => t().doc.alignRight }
	];

	/** Inserts a token at the caret of the header or footer input. */
	function token(which: 'header' | 'footer', tok: string) {
		const hf = which === 'header' ? header : footer;
		const el = inputs[which];
		const at = el?.selectionStart ?? hf.text.length;
		const end = el?.selectionEnd ?? at;
		hf.text = hf.text.slice(0, at) + tok + hf.text.slice(end);
		requestAnimationFrame(() => {
			el?.focus();
			el?.setSelectionRange(at + tok.length, at + tok.length);
		});
	}

	function submit(e: Event) {
		e.preventDefault();
		const clean = (h: HeaderFooter) => (h.text.trim() ? { text: h.text, align: h.align } : undefined);
		const next: PageSetup = { ...init, header: clean(header), footer: clean(footer), differentFirst: differentFirst || undefined };
		onapply(next);
		onclose();
	}
</script>

<svelte:window onkeydown={(e) => e.key === 'Escape' && onclose()} />

<div class="fixed inset-0 z-[60] grid place-items-center bg-black/40 p-4" role="presentation" onmousedown={(e) => e.target === e.currentTarget && onclose()}>
	<div class="w-full max-w-md" role="dialog" aria-modal="true" aria-labelledby="hf-title">
		<form class="rounded-xl border border-line bg-surface p-5 shadow-2xl" onsubmit={submit}>
			<h2 id="hf-title" class="mb-4 font-semibold">{t().doc.headerFooter}</h2>
			{#each [['header', header], ['footer', footer]] as const as [which, hf] (which)}
				<fieldset class="mb-4 text-sm">
					<legend class="mb-1 text-muted">{which === 'header' ? t().doc.header : t().doc.footer}</legend>
					<div class="flex gap-1">
						<input class="input min-w-0 flex-1" bind:this={inputs[which]} bind:value={hf.text} placeholder={t().doc.hfPlaceholder} aria-label={which === 'header' ? t().doc.header : t().doc.footer} />
						{#each ALIGNS as a (a.v)}
							<button type="button" class="tb {hf.align === a.v ? 'bg-accent-soft text-accent' : ''}" title={a.label()} aria-label={a.label()} aria-pressed={hf.align === a.v} onclick={() => (hf.align = a.v)}><Icon name={a.icon} size={16} /></button>
						{/each}
					</div>
					<div class="mt-1.5 flex flex-wrap gap-1.5">
						<button type="button" class="btn !px-2 !py-0.5 text-xs" onclick={() => token(which, '{page}')}>+ {t().doc.insertPageNumber}</button>
						<button type="button" class="btn !px-2 !py-0.5 text-xs" onclick={() => token(which, '{pages}')}>+ {t().doc.insertPageCount}</button>
					</div>
				</fieldset>
			{/each}
			<label class="mb-2 flex items-center gap-2 text-sm"><input type="checkbox" bind:checked={differentFirst} />{t().doc.differentFirst}</label>
			<p class="text-xs leading-snug text-faint">{t().doc.hfHint}</p>
			<div class="mt-5 flex justify-end gap-2">
				<button type="button" class="btn" onclick={onclose}>{t().common.cancel}</button>
				<button type="submit" class="btn btn-primary">{t().common.apply}</button>
			</div>
		</form>
	</div>
</div>
