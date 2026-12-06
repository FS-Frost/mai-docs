<script lang="ts">
	// Translate (like Edge's, but in a side panel): the selected text or the current page, translated by Gemini with
	// the user's key. Streams the result; Copy puts it on the clipboard.
	import { onDestroy } from 'svelte';
	import { ai, setModel } from '../../ai/settings.svelte.ts';
	import { defaultModel, GeminiError, listModels, mergeParts, streamGenerate, type Part } from '../../ai/gemini.ts';
	import { i18n, t } from '../../i18n/index.svelte.ts';
	import { withBase } from '../../client/base.ts';
	import { toast } from '../../client/toast.svelte.ts';
	import Icon from '../Icon.svelte';

	let { source, onclose }: { source: () => Promise<{ text: string; what: 'selection' | 'page'; page: number }>; onclose: () => void } = $props();

	const LANGS = ['es', 'en', 'pt', 'fr', 'de', 'it', 'zh', 'ja', 'ko'];
	let target = $state(i18n.locale);
	let result = $state('');
	let busy = $state(false);
	let error = $state('');
	let what = $state('');
	let abort: AbortController | null = null;
	onDestroy(() => abort?.abort());

	const langName = (code: string) => new Intl.DisplayNames([i18n.locale], { type: 'language' }).of(code) ?? code;

	async function run() {
		if (!ai.key) return;
		abort?.abort();
		abort = new AbortController();
		busy = true;
		error = '';
		result = '';
		try {
			const src = await source();
			what = src.what === 'selection' ? t().pdf.translatingSelection : t().pdf.translatingPage(src.page);
			if (!src.text.trim()) throw new Error(t().pdf.nothingToTranslate);
			let model = ai.model;
			if (!model) {
				model = defaultModel(await listModels(ai.key)) ?? '';
				if (model) setModel(model);
			}
			const parts: Part[] = [];
			const system = `Translate the user's text into ${new Intl.DisplayNames(['en'], { type: 'language' }).of(target)}. Keep the meaning, the paragraph breaks and any numbers. Output only the translation, without comments.`;
			for await (const c of streamGenerate({ key: ai.key, model, system, contents: [{ role: 'user', parts: [{ text: src.text.slice(0, 60000) }] }], temperature: 0.2, signal: abort.signal })) {
				mergeParts(parts, c.parts);
				result = parts.filter((p) => typeof p.text === 'string' && !p.thought).map((p) => p.text).join('');
			}
		} catch (e) {
			if (e instanceof GeminiError) error = e.kind === 'other' ? t().ai.errors.other + e.message : t().ai.errors[e.kind];
			else error = (e as Error)?.message ?? String(e);
		} finally {
			busy = false;
		}
	}

	$effect(() => {
		void target;
		void run();
	});

	async function copy() {
		await navigator.clipboard.writeText(result).catch(() => {});
		toast.success(t().pdf.copied);
	}
</script>

<aside class="no-print flex w-80 shrink-0 flex-col border-l border-line bg-surface" aria-label={t().pdf.translate}>
	<div class="flex items-center gap-1 border-b border-line px-3 py-2">
		<Icon name="translate" size={16} />
		<h2 class="flex-1 text-sm font-semibold">{t().pdf.translate}</h2>
		<button class="tb" aria-label={t().common.close} title={t().common.close} onclick={onclose}><Icon name="x" size={16} /></button>
	</div>
	{#if !ai.key}
		<div class="m-3 rounded-lg border border-line bg-surface-2 p-3 text-sm">
			<p class="mb-2">{t().pdf.translateNeedsKey}</p>
			<a class="btn btn-primary !py-1" href={withBase('/settings#ai')}><Icon name="settings" size={14} />{t().ai.goSettings}</a>
		</div>
	{:else}
		<div class="flex items-center gap-2 border-b border-line px-3 py-2 text-sm">
			<label class="flex flex-1 items-center gap-2"
				><span class="text-muted">{t().pdf.translateTo}</span>
				<select class="select flex-1" bind:value={target}>{#each LANGS as l (l)}<option value={l}>{langName(l)}</option>{/each}</select></label
			>
			<button class="tb" title={t().pdf.translateAgain} aria-label={t().pdf.translateAgain} disabled={busy} onclick={run}><Icon name="restore" size={16} /></button>
		</div>
		<p class="px-3 pt-2 text-xs text-faint">{what}</p>
		<div class="min-h-0 flex-1 overflow-y-auto px-3 py-2 text-sm whitespace-pre-wrap [scrollbar-width:thin]" aria-live="polite">
			{#if error}<p class="rounded border border-bad/40 bg-bad/10 p-2 text-bad">{error}</p>{:else if result}{result}{:else if busy}<p class="animate-pulse text-muted">{t().ai.thinking}</p>{/if}
		</div>
		<div class="flex gap-2 border-t border-line p-2">
			<button class="btn !py-1" disabled={!result} onclick={copy}><Icon name="copy" size={14} />{t().pdf.copy}</button>
			{#if busy}<button class="btn !py-1" onclick={() => abort?.abort()}>{t().ai.stop}</button>{/if}
		</div>
	{/if}
</aside>
