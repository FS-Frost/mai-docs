<script lang="ts">
	// Data validation rules of the active sheet (Google Sheets' side panel): list, add for the selection, edit, remove.
	// Edits are made on a draft and applied with "Done" (one undo step).
	import { untrack } from 'svelte';
	import { rangeA1, parseRefText, type Range } from '../../sheets/addr.ts';
	import { fromCanonical, toCanonical } from '../../sheets/formula/locale.ts';
	import { isKnownFunction } from '../../sheets/formula/functions.ts';
	import { tryParse } from '../../sheets/formula/parse.ts';
	import { parseInput } from '../../sheets/input.ts';
	import { serialToParts, dateSerial } from '../../sheets/values.ts';
	import { CHIP_COLORS, type DateOp, type NumOp, type TextOp, type Validation, type ValidationRule } from '../../sheets/validation.ts';
	import { describeRule } from '../../sheets/validation-text.ts';
	import type { SheetView } from '../../sheets/view.svelte.ts';
	import { dep } from '../../client/dep.ts';
	import { i18n, t } from '../../i18n/index.svelte.ts';
	import Icon from '../Icon.svelte';

	let { view, onclose }: { view: SheetView; onclose: () => void } = $props();

	const book = $derived(view.book);
	const rules = $derived(dep(book.rev, [...book.active.validations]));

	type Kind = ValidationRule['kind'];
	type Draft = {
		id: string | null;
		ranges: string;
		kind: Kind;
		items: string[];
		colors: string[];
		chips: boolean;
		listRange: string;
		custom: boolean;
		checked: string;
		unchecked: string;
		numOp: NumOp;
		dateOp: DateOp;
		textOp: TextOp;
		a: string;
		b: string;
		text: string;
		formula: string;
		reject: boolean;
		help: string;
	};
	let draft = $state<Draft | null>(null);
	let error = $state('');

	const loc = () => i18n.locale;
	const numText = (n: number | undefined) => (n === undefined ? '' : loc() === 'es' ? String(n).replace('.', ',') : String(n));
	const dateText = (n: number | undefined) => {
		if (n === undefined) return '';
		const p = serialToParts(n);
		return `${p.y}-${String(p.m).padStart(2, '0')}-${String(p.d).padStart(2, '0')}`;
	};

	function toDraft(v: Validation | null): Draft {
		const sel = untrack(() => view.ranges.map((g) => rangeA1(g)).join(', '));
		const base: Draft = { id: null, ranges: sel, kind: 'list', items: ['', ''], colors: [CHIP_COLORS[0], CHIP_COLORS[1]], chips: true, listRange: '', custom: false, checked: '', unchecked: '', numOp: 'between', dateOp: 'valid', textOp: 'contains', a: '', b: '', text: '', formula: '', reject: false, help: '' };
		if (!v) return base;
		const d: Draft = { ...base, id: v.id, ranges: v.ranges.map((g) => rangeA1(g)).join(', '), kind: v.rule.kind, reject: v.reject, help: v.help ?? '' };
		const r = v.rule;
		if (r.kind === 'list') {
			d.items = [...r.items];
			d.colors = r.items.map((x, i) => r.colors?.[x] ?? CHIP_COLORS[i % CHIP_COLORS.length]);
			d.chips = r.chips !== false;
		} else if (r.kind === 'listRange') {
			d.listRange = r.range;
			d.chips = r.chips !== false;
		} else if (r.kind === 'checkbox') {
			d.custom = r.checked !== undefined;
			d.checked = r.checked ?? '';
			d.unchecked = r.unchecked ?? '';
		} else if (r.kind === 'number') {
			d.numOp = r.op;
			d.a = numText(r.a);
			d.b = numText(r.b);
		} else if (r.kind === 'date') {
			d.dateOp = r.op;
			d.a = dateText(r.a);
			d.b = dateText(r.b);
		} else if (r.kind === 'text') {
			d.textOp = r.op;
			d.text = r.value ?? '';
		} else d.formula = `=${fromCanonical(r.f, loc())}`;
		return d;
	}

	const parseNum = (s: string) => {
		const v = parseInput(s, loc()).v;
		return typeof v === 'number' ? v : undefined;
	};
	const parseDate = (s: string) => {
		const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
		return m ? dateSerial(Number(m[1]), Number(m[2]), Number(m[3])) : undefined;
	};
	const two = (op: string) => op === 'between' || op === 'notBetween';

	/** Draft → rule, or an error message. */
	function build(d: Draft): { ranges: Range[]; rule: ValidationRule } | string {
		const ranges = d.ranges
			.split(/[,;]/)
			.map((x) => parseRefText(x))
			.filter((g): g is Range => !!g);
		if (!ranges.length) return t().validation.invalidRange;
		switch (d.kind) {
			case 'list': {
				const pairs = d.items.map((x, i) => [x.trim(), d.colors[i]] as const).filter(([x]) => x);
				return { ranges, rule: { kind: 'list', items: pairs.map(([x]) => x), colors: Object.fromEntries(pairs), chips: d.chips } };
			}
			case 'listRange': {
				const text = d.listRange.trim().replace(/^=/, '');
				if (!text || !tryParse(text)) return t().validation.invalidRange;
				return { ranges, rule: { kind: 'listRange', range: text, chips: d.chips } };
			}
			case 'checkbox':
				return { ranges, rule: d.custom ? { kind: 'checkbox', checked: d.checked || 'TRUE', unchecked: d.unchecked } : { kind: 'checkbox' } };
			case 'number': {
				const a = parseNum(d.a);
				const b = two(d.numOp) ? parseNum(d.b) : undefined;
				if (a === undefined || (two(d.numOp) && b === undefined)) return t().validation.value;
				return { ranges, rule: { kind: 'number', op: d.numOp, a, b } };
			}
			case 'date': {
				if (d.dateOp === 'valid') return { ranges, rule: { kind: 'date', op: 'valid' } };
				const a = parseDate(d.a);
				const b = two(d.dateOp) ? parseDate(d.b) : undefined;
				if (a === undefined || (two(d.dateOp) && b === undefined)) return t().validation.value;
				return { ranges, rule: { kind: 'date', op: d.dateOp, a, b } };
			}
			case 'text':
				return { ranges, rule: { kind: 'text', op: d.textOp, value: d.textOp === 'email' || d.textOp === 'url' ? undefined : d.text } };
			case 'formula': {
				const f = toCanonical(d.formula.trim().replace(/^=/, ''), loc(), isKnownFunction);
				if (!f || !tryParse(f)) return t().sheet.parseError;
				return { ranges, rule: { kind: 'formula', f } };
			}
		}
	}

	function apply() {
		if (!draft) return;
		const res = build(draft);
		if (typeof res === 'string') {
			error = res;
			return;
		}
		const v: Validation = { id: draft.id ?? crypto.randomUUID(), ranges: res.ranges, rule: res.rule, reject: draft.reject, help: draft.help.trim() || undefined };
		const list = book.active.validations;
		const next = draft.id ? list.map((x) => (x.id === draft!.id ? v : x)) : [...list, v];
		book.setValidations(book.active.id, structuredClone(next));
		draft = null;
		error = '';
	}

	function remove(id: string) {
		book.setValidations(book.active.id, book.active.validations.filter((x) => x.id !== id));
		if (draft?.id === id) draft = null;
	}

	const NUM_OPS: NumOp[] = ['between', 'notBetween', 'eq', 'ne', 'gt', 'gte', 'lt', 'lte'];
	const DATE_OPS: DateOp[] = ['valid', 'eq', 'before', 'after', 'onOrBefore', 'onOrAfter', 'between', 'notBetween'];
	const TEXT_OPS: TextOp[] = ['contains', 'notContains', 'equals', 'email', 'url'];
	const KINDS: Kind[] = ['list', 'listRange', 'checkbox', 'number', 'date', 'text', 'formula'];
</script>

<aside class="no-print flex h-full w-80 shrink-0 flex-col border-l border-line bg-surface" aria-label={t().validation.title}>
	<div class="flex items-center gap-2 border-b border-line px-3 py-2">
		<h2 class="flex-1 text-sm font-semibold">{t().validation.title}</h2>
		<button class="tb" aria-label={t().common.close} title={t().common.close} onclick={onclose}><Icon name="x" size={16} /></button>
	</div>
	<div class="flex-1 space-y-3 overflow-y-auto p-3 text-sm">
		{#if !draft}
			{#each rules as v (v.id)}
				<div class="group flex items-start gap-2 rounded-lg border border-line p-2 hover:border-accent">
					<button class="min-w-0 flex-1 text-left" onclick={() => ((draft = toDraft(v)), (error = ''))}>
						<span class="block font-mono text-xs text-muted">{v.ranges.map((g) => rangeA1(g)).join(', ')}</span>
						<span class="block truncate">{describeRule(v.rule, i18n.locale)}</span>
					</button>
					<button class="tb shrink-0" title={t().validation.removeRule} aria-label={t().validation.removeRule} onclick={() => remove(v.id)}><Icon name="trash" size={16} /></button>
				</div>
			{:else}
				<p class="text-muted">{t().validation.noRules}</p>
			{/each}
			<button class="btn w-full justify-center" onclick={() => ((draft = toDraft(null)), (error = ''))}><Icon name="plus" size={16} />{t().validation.addRule}</button>
		{:else}
			{@const d = draft}
			<label class="block">
				<span class="mb-1 block text-xs text-muted">{t().validation.applyTo}</span>
				<input class="input w-full font-mono" bind:value={d.ranges} />
			</label>
			<label class="block">
				<span class="mb-1 block text-xs text-muted">{t().validation.criteria}</span>
				<select class="select w-full" bind:value={d.kind}>
					{#each KINDS as k (k)}<option value={k}>{t().validation.kinds[k]}</option>{/each}
				</select>
			</label>
			{#if d.kind === 'list'}
				<div class="space-y-1">
					{#each d.items as _, i (i)}
						<div class="flex items-center gap-1">
							<input type="color" class="size-7 shrink-0 cursor-pointer rounded border border-line" bind:value={d.colors[i]} aria-label={t().validation.color} />
							<input class="input min-w-0 flex-1" placeholder={t().validation.item(i + 1)} bind:value={d.items[i]} />
							<button class="tb shrink-0" aria-label={t().validation.removeRule} onclick={() => (d.items.splice(i, 1), d.colors.splice(i, 1))}><Icon name="x" size={14} /></button>
						</div>
					{/each}
					<button class="btn btn-ghost text-xs" onclick={() => (d.items.push(''), d.colors.push(CHIP_COLORS[d.items.length % CHIP_COLORS.length]))}><Icon name="plus" size={14} />{t().validation.addItem}</button>
				</div>
			{:else if d.kind === 'listRange'}
				<input class="input w-full font-mono" placeholder={t().validation.rangeHint} bind:value={d.listRange} />
			{:else if d.kind === 'checkbox'}
				<label class="flex items-center gap-2"><input type="checkbox" bind:checked={d.custom} />{t().validation.customValues}</label>
				{#if d.custom}
					<div class="grid grid-cols-2 gap-2">
						<input class="input" placeholder={t().validation.checkedValue} bind:value={d.checked} />
						<input class="input" placeholder={t().validation.uncheckedValue} bind:value={d.unchecked} />
					</div>
				{/if}
			{:else if d.kind === 'number' || d.kind === 'date'}
				{@const isDate = d.kind === 'date'}
				{#if isDate}
					<select class="select w-full" bind:value={d.dateOp}>{#each DATE_OPS as o (o)}<option value={o}>{t().validation.dateOps[o]}</option>{/each}</select>
				{:else}
					<select class="select w-full" bind:value={d.numOp}>{#each NUM_OPS as o (o)}<option value={o}>{t().validation.ops[o]}</option>{/each}</select>
				{/if}
				{#if !(isDate && d.dateOp === 'valid')}
					<div class="flex items-center gap-2">
						<input class="input min-w-0 flex-1" type={isDate ? 'date' : 'text'} inputmode={isDate ? undefined : 'decimal'} placeholder={t().validation.value} bind:value={d.a} />
						{#if two(isDate ? d.dateOp : d.numOp)}
							<span class="text-xs text-muted">{t().validation.and}</span>
							<input class="input min-w-0 flex-1" type={isDate ? 'date' : 'text'} inputmode={isDate ? undefined : 'decimal'} placeholder={t().validation.value} bind:value={d.b} />
						{/if}
					</div>
				{/if}
			{:else if d.kind === 'text'}
				<select class="select w-full" bind:value={d.textOp}>{#each TEXT_OPS as o (o)}<option value={o}>{t().validation.textOps[o]}</option>{/each}</select>
				{#if d.textOp !== 'email' && d.textOp !== 'url'}<input class="input w-full" placeholder={t().validation.value} bind:value={d.text} />{/if}
			{:else}
				<input class="input w-full font-mono" placeholder="=" bind:value={d.formula} />
			{/if}
			{#if d.kind === 'list' || d.kind === 'listRange'}
				<label class="flex items-center gap-2"><input type="checkbox" bind:checked={d.chips} />{t().validation.chips}</label>
			{/if}
			<fieldset class="space-y-1">
				<legend class="mb-1 text-xs text-muted">{t().validation.ifInvalid}</legend>
				<label class="flex items-center gap-2"><input type="radio" name="vreject" checked={!d.reject} onchange={() => (d.reject = false)} />{t().validation.warn}</label>
				<label class="flex items-center gap-2"><input type="radio" name="vreject" checked={d.reject} onchange={() => (d.reject = true)} />{t().validation.reject}</label>
			</fieldset>
			<label class="block">
				<span class="mb-1 block text-xs text-muted">{t().validation.help}</span>
				<input class="input w-full" bind:value={d.help} />
			</label>
			{#if error}<p class="text-xs text-bad" role="alert">{error}</p>{/if}
			<div class="flex justify-between gap-2 pt-1">
				{#if d.id}<button class="btn btn-ghost text-bad" onclick={() => remove(d.id!)}>{t().validation.removeRule}</button>{:else}<span></span>{/if}
				<div class="flex gap-2">
					<button class="btn" onclick={() => ((draft = null), (error = ''))}>{t().common.cancel}</button>
					<button class="btn btn-primary" onclick={apply}>{t().validation.done}</button>
				</div>
			</div>
		{/if}
	</div>
</aside>
