<script lang="ts">
	import type { SheetView } from '../../sheets/view.svelte.ts';
	import { t } from '../../i18n/index.svelte.ts';
	import Icon from '../Icon.svelte';
	import { toggleAbsolute } from '../../sheets/formula/absolute.ts';
	import { FUNCTION_NAMES } from '../../sheets/formula/functions.ts';
	import FormulaAssist from './FormulaAssist.svelte';
	import FormulaText from './FormulaText.svelte';

	let { view, readonly = false }: { view: SheetView; readonly?: boolean } = $props();

	let nameDraft = $state('');
	let nameFocus = $state(false);
	let input = $state<HTMLTextAreaElement>();
	let caret = $state(0);
	let focused = $state(false);
	let scrollTop = $state(0);
	let assist = $state<ReturnType<typeof FormulaAssist>>();
	const trackCaret = () => input && (caret = input.selectionStart ?? 0);
	const sheetNames = $derived((void view.book.rev, view.book.wb.sheets.map((s) => s.name)));
	/** Colored text and typing help while a formula is being edited here. */
	const formula = $derived(!!view.edit && view.edit.from === 'bar' && view.edit.text.startsWith('='));

	function applyAssist(next: { text: string; caret: number }) {
		if (!view.edit || !input) return;
		view.edit.text = next.text;
		input.value = next.text;
		input.setSelectionRange(next.caret, next.caret);
		caret = next.caret;
	}

	const shown = $derived.by(() => {
		void view.book.rev;
		return view.edit ? view.edit.text : view.cellText();
	});

	/** The selected cell holds a formula that could not be read (#ERROR!): say why, like Sheets does. */
	const parseError = $derived.by(() => {
		void view.book.rev;
		if (view.edit) return false;
		const v = view.book.cell(view.sheet, view.active.r, view.active.c)?.v;
		return typeof v === 'object' && v !== null && 'e' in v && v.e === '#ERROR!';
	});

	$effect(() => {
		if (!nameFocus) nameDraft = view.nameBox;
	});

	function onInput(e: Event) {
		const v = (e.currentTarget as HTMLTextAreaElement).value;
		if (!view.edit) view.startEdit(v, 'edit', 'bar');
		else {
			view.edit.text = v;
			view.edit.from = 'bar';
		}
	}

	function onKey(e: KeyboardEvent) {
		if (e.isComposing) return;
		if (formula && assist?.key(e)) return;
		if (e.key === 'F4' && input) {
			// Excel / Sheets: cycle the reference at the caret A1 → $A$1 → A$1 → $A1.
			e.preventDefault();
			if (readonly || !input.value.startsWith('=')) return;
			const r = toggleAbsolute(input.value, input.selectionStart ?? input.value.length, input.selectionEnd ?? input.value.length);
			if (!r) return;
			if (!view.edit) view.startEdit(r.text, 'edit', 'bar');
			else {
				view.edit.text = r.text;
				view.edit.from = 'bar';
			}
			input.value = r.text;
			input.setSelectionRange(r.from, r.to);
			const el = input;
			queueMicrotask(() => el.setSelectionRange(r.from, r.to));
			return;
		}
		if (e.key === 'Enter' && !e.altKey) {
			e.preventDefault();
			if (e.ctrlKey || e.metaKey) view.commitAll();
			else {
				view.commit();
				view.enter(e.shiftKey);
			}
			view.focusTick++;
		} else if (e.key === 'Enter' && e.altKey) {
			e.preventDefault();
			const el = e.currentTarget as HTMLTextAreaElement;
			const pos = el.selectionStart;
			const v = el.value.slice(0, pos) + '\n' + el.value.slice(el.selectionEnd);
			el.value = v;
			el.setSelectionRange(pos + 1, pos + 1);
			onInput(e);
		} else if (e.key === 'Escape') {
			e.preventDefault();
			view.cancel();
			view.focusTick++;
		} else if (e.key === 'Tab') {
			e.preventDefault();
			view.commit();
			view.tab(e.shiftKey);
			view.focusTick++;
		}
	}
</script>

<div class="no-print flex items-stretch gap-1 border-b border-line bg-surface px-2 py-1">
	<input
		class="input w-24 shrink-0 !py-0.5 text-center font-mono text-xs sm:w-28"
		aria-label={t().sheet.nameBox}
		title={t().sheet.nameBox}
		bind:value={nameDraft}
		onfocus={(e) => {
			nameFocus = true;
			(e.currentTarget as HTMLInputElement).select();
		}}
		onblur={() => (nameFocus = false)}
		onkeydown={(e) => {
			if (e.key === 'Enter') {
				e.preventDefault();
				if (!view.goTo(nameDraft)) nameDraft = view.nameBox;
				(e.currentTarget as HTMLInputElement).blur();
			}
			if (e.key === 'Escape') {
				nameDraft = view.nameBox;
				view.focusTick++;
			}
		}}
	/>
	<span class="grid w-7 shrink-0 place-items-center text-faint" aria-hidden="true"><Icon name="fx" size={16} /></span>
	<div class="relative min-w-0 flex-1">
		{#if formula}
			<FormulaText text={shown} class="input pointer-events-none absolute inset-0 overflow-hidden !border-transparent !bg-surface !py-0.5 font-mono text-[13px] leading-5 break-words whitespace-pre-wrap" style="padding-top:calc(0.125rem - {scrollTop}px)" />
		{/if}
		<textarea
			bind:this={input}
			class="input relative block min-h-7 w-full resize-none !py-0.5 font-mono text-[13px] leading-5 {formula ? '!bg-transparent text-transparent caret-fg' : ''}"
			rows="1"
			value={shown}
			aria-label={t().sheet.formulaBar}
			spellcheck="false"
			readonly={readonly}
			oninput={(e) => (onInput(e), trackCaret())}
			onkeydown={onKey}
			onkeyup={trackCaret}
			onclick={trackCaret}
			onscroll={(e) => (scrollTop = (e.currentTarget as HTMLTextAreaElement).scrollTop)}
			onfocus={() => {
				focused = true;
				if (view.edit) view.edit.from = 'bar';
			}}
			onblur={() => (focused = false)}
		></textarea>
		{#if formula && focused && view.edit}
			<FormulaAssist bind:this={assist} text={view.edit.text} {caret} sheets={sheetNames} fnNames={FUNCTION_NAMES} style="left:0;top:calc(100% + 4px)" onapply={applyAssist} />
		{/if}
	</div>
	{#if parseError}<span class="shrink-0 px-2 text-xs text-bad" role="status">{t().sheet.parseError}</span>{/if}
</div>
