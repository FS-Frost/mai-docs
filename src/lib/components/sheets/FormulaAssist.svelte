<script lang="ts">
	// Help while typing a formula (cell editor and formula bar): suggestions for the word at the caret (functions with
	// their summary, sheet names) and a help card for the function around the caret (signature with the current
	// argument, summary, example, arguments). The card can be collapsed to the signature (F1); the choice is kept.
	import { i18n, t } from '../../i18n/index.svelte.ts';
	import { applySuggestion, callHelp, suggest, type Suggestion } from '../../sheets/formula/assist.ts';
	import { docsNow, loadDocs, type DocIndex } from '../../sheets/formula/docs/index.ts';
	import { fromCanonical } from '../../sheets/formula/locale.ts';
	import type { ArgDoc } from '../../sheets/formula/docs/types.ts';
	import { isKnownFunction } from '../../sheets/formula/functions.ts';
	import Icon from '../Icon.svelte';

	let {
		text,
		caret,
		sheets,
		fnNames,
		style = '',
		onapply
	}: {
		text: string;
		caret: number;
		sheets: string[];
		fnNames: string[];
		/** Position of the panel (absolute, in the parent's box). */
		style?: string;
		onapply: (next: { text: string; caret: number }) => void;
	} = $props();

	let docs = $state.raw<DocIndex | null>(docsNow());
	$effect(() => {
		if (!docs && text.startsWith('=')) void loadDocs().then((d) => (docs = d));
	});

	const locale = $derived(i18n.locale);
	const sug = $derived(suggest(text, caret, locale, docs, fnNames, sheets));
	const help = $derived(sug ? null : callHelp(text, caret, locale, docs, isKnownFunction));
	let index = $state(0);
	let dismissed = $state('');
	$effect(() => {
		void sug?.from;
		void sug?.items.length;
		index = 0;
	});
	const open = $derived(!!sug && dismissed !== `${sug.from}:${text.slice(sug.from, sug.to)}`);

	const KEY = 'mai.formulaHelp';
	let collapsed = $state(typeof localStorage !== 'undefined' && localStorage.getItem(KEY) === 'min');
	function toggle() {
		collapsed = !collapsed;
		try {
			localStorage.setItem(KEY, collapsed ? 'min' : 'full');
		} catch {
			/* ignore */
		}
	}

	function accept(s: Suggestion) {
		if (!sug) return;
		onapply(applySuggestion(text, sug, s));
	}

	/** Keyboard while typing: returns true when the key was used here (suggestion list, F1). */
	export function key(e: KeyboardEvent): boolean {
		if (e.key === 'F1') {
			e.preventDefault();
			toggle();
			return true;
		}
		if (!open || !sug) return false;
		if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
			e.preventDefault();
			index = (index + (e.key === 'ArrowDown' ? 1 : -1) + sug.items.length) % sug.items.length;
			return true;
		}
		if ((e.key === 'Tab' || e.key === 'Enter') && !e.shiftKey && !e.altKey && !e.ctrlKey && !e.metaKey) {
			e.preventDefault();
			accept(sug.items[index]);
			return true;
		}
		if (e.key === 'Escape') {
			e.preventDefault();
			dismissed = `${sug.from}:${text.slice(sug.from, sug.to)}`;
			return true;
		}
		return false;
	}

	const sep = $derived(locale === 'es' ? '; ' : ', ');
	const label = (a: ArgDoc) => (a[4]?.includes('?') ? `[${a[locale === 'es' ? 1 : 0]}]` : a[locale === 'es' ? 1 : 0]);
	const repeats = $derived(!!help?.args.some((a) => a[4]?.includes('+')));
</script>

{#if open && sug}
	<div class="menu absolute z-40 !min-w-56 max-w-[min(26rem,92vw)] py-0.5 text-xs" {style} role="listbox" aria-label={t().sheet.suggestions} data-fn-list>
		{#each sug.items as s, i (s.kind + s.label)}
			<button
				class="flex w-full flex-col items-start gap-0 px-3 py-1 text-left {i === index ? 'bg-accent-soft' : 'hover:bg-surface-2'}"
				role="option"
				aria-selected={i === index}
				onpointerdown={(e) => {
					e.preventDefault();
					accept(s);
				}}
				onpointerenter={() => (index = i)}
			>
				<span class="font-mono font-medium {i === index ? 'text-accent' : 'text-fg'}">{s.kind === 'sheet' ? `${s.label}!` : s.label}</span>
				{#if s.kind === 'sheet'}<span class="text-faint">{t().sheet.sheetSuggestion}</span>{:else if s.summary && i === index}<span class="text-muted">{s.summary}</span>{/if}
			</button>
		{/each}
	</div>
{:else if help}
	<div class="absolute z-40 w-[min(26rem,92vw)] rounded-lg border border-line bg-surface text-xs shadow-xl" {style} role="note" aria-label={t().sheet.formulaHelp}>
		<div class="flex items-start gap-1 px-3 py-1.5">
			<p class="min-w-0 flex-1 font-mono leading-5 break-words">
				<span class="font-semibold text-fg">{help.name}</span>(
				{#each help.args as a, i (i)}<span class={i === help.current ? 'rounded bg-accent-soft px-0.5 font-semibold text-accent' : 'text-muted'}>{label(a)}</span>{i < help.args.length - 1 ? sep : ''}{/each}{#if repeats}{sep}…{/if})
			</p>
			{#if help.entry}
				<button
					class="tb !p-0.5"
					title="{collapsed ? t().sheet.helpExpand : t().sheet.helpCollapse} (F1)"
					aria-label={collapsed ? t().sheet.helpExpand : t().sheet.helpCollapse}
					aria-expanded={!collapsed}
					onpointerdown={(e) => (e.preventDefault(), toggle())}><Icon name={collapsed ? 'chevronDown' : 'chevronUp'} size={14} /></button
				>
			{/if}
		</div>
		{#if help.entry && !collapsed}
			<div class="space-y-2 border-t border-line px-3 py-2">
				<p class="text-fg">{help.summary}</p>
				<div>
					<p class="mb-0.5 text-[0.7rem] font-medium tracking-wide text-faint uppercase">{t().sheet.helpExample}</p>
					<p class="font-mono text-muted">={fromCanonical(help.example, locale)}</p>
				</div>
				{#if help.args.length}
					<dl class="space-y-1">
						{#each help.args as a, i (i)}
							<div class={i === help.current ? 'text-fg' : 'text-muted'}>
								<dt class="inline font-mono font-medium {i === help.current ? 'text-accent' : ''}">{a[locale === 'es' ? 1 : 0]}</dt>
								<dd class="inline">— {a[locale === 'es' ? 3 : 2]}{a[4]?.includes('?') ? ` (${t().sheet.helpOptional})` : ''}</dd>
							</div>
						{/each}
					</dl>
				{/if}
			</div>
		{/if}
	</div>
{/if}
