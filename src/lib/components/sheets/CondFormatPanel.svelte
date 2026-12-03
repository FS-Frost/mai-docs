<script lang="ts">
	// Conditional formatting rules of the active sheet (Google Sheets' side panel): list with previews, priority
	// (up/down), add for the selection, edit (single color or color scale), remove. Draft → "Done" = one undo step.
	import { untrack } from 'svelte';
	import { rangeA1, parseRefText, type Range } from '../../sheets/addr.ts';
	import { DEFAULT_CF_STYLE, SCALE_PRESETS, type CfCond, type CfRule, type CfStyle, type DateWhen, type ScalePoint } from '../../sheets/condformat.ts';
	import { fromCanonical, toCanonical } from '../../sheets/formula/locale.ts';
	import { isKnownFunction } from '../../sheets/formula/functions.ts';
	import { tryParse } from '../../sheets/formula/parse.ts';
	import { parseInput } from '../../sheets/input.ts';
	import { dateSerial, serialToParts } from '../../sheets/values.ts';
	import type { NumOp } from '../../sheets/validation.ts';
	import type { SheetView } from '../../sheets/view.svelte.ts';
	import { dep } from '../../client/dep.ts';
	import { i18n, t } from '../../i18n/index.svelte.ts';
	import Icon from '../Icon.svelte';

	let { view, onclose }: { view: SheetView; onclose: () => void } = $props();

	const book = $derived(view.book);
	const rules = $derived(dep(book.rev, [...book.active.condFormats]));

	type CondKey = keyof ReturnType<typeof t>['cf']['conds'];
	const COND_KEYS = Object.keys(t().cf.conds) as CondKey[];
	type PointKind = ScalePoint['kind'];
	type Draft = {
		id: string | null;
		ranges: string;
		type: 'single' | 'scale';
		cond: CondKey;
		a: string;
		b: string;
		text: string;
		when: DateWhen;
		date: string;
		formula: string;
		style: CfStyle;
		min: { kind: PointKind; value: string; color: string };
		mid: { kind: PointKind | 'none'; value: string; color: string };
		max: { kind: PointKind; value: string; color: string };
	};
	let draft = $state<Draft | null>(null);
	let error = $state('');

	const loc = () => i18n.locale;
	const numText = (n: number | undefined) => (n === undefined ? '' : loc() === 'es' ? String(n).replace('.', ',') : String(n));
	const parseNum = (s: string) => {
		const v = parseInput(s, loc()).v;
		return typeof v === 'number' ? v : undefined;
	};
	const dateText = (n: number | undefined) => {
		if (n === undefined) return '';
		const p = serialToParts(n);
		return `${p.y}-${String(p.m).padStart(2, '0')}-${String(p.d).padStart(2, '0')}`;
	};
	const parseDate = (s: string) => {
		const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
		return m ? dateSerial(Number(m[1]), Number(m[2]), Number(m[3])) : undefined;
	};

	function condKey(c: CfCond): CondKey {
		if (c.kind === 'text') return `text:${c.op}` as CondKey;
		if (c.kind === 'date') return `date:${c.op}` as CondKey;
		if (c.kind === 'number') return `num:${c.op}` as CondKey;
		return c.kind;
	}

	function toDraft(rule: CfRule | null): Draft {
		const sel = untrack(() => view.ranges.map((g) => rangeA1(g)).join(', '));
		const p = SCALE_PRESETS[0];
		const base: Draft = {
			id: null,
			ranges: sel,
			type: 'single',
			cond: 'num:gt',
			a: '',
			b: '',
			text: '',
			when: 'today',
			date: '',
			formula: '',
			style: { ...DEFAULT_CF_STYLE },
			min: { kind: 'min', value: '', color: p.min },
			mid: { kind: 'none', value: '50', color: '#ffd666' },
			max: { kind: 'max', value: '', color: p.max }
		};
		if (!rule) return base;
		const d: Draft = { ...base, id: rule.id, ranges: rule.ranges.map((g) => rangeA1(g)).join(', '), type: rule.type };
		if (rule.type === 'scale') {
			const pt = (x: ScalePoint) => ({ kind: x.kind, value: numText(x.value), color: x.color });
			d.min = pt(rule.min);
			d.max = pt(rule.max);
			d.mid = rule.mid ? pt(rule.mid) : { ...base.mid };
			return d;
		}
		d.style = { ...rule.style };
		d.cond = condKey(rule.cond);
		const c = rule.cond;
		if (c.kind === 'number') {
			d.a = numText(c.a);
			d.b = numText(c.b);
		} else if (c.kind === 'text') d.text = c.value;
		else if (c.kind === 'date') {
			d.when = c.when;
			d.date = dateText(c.value);
		} else if (c.kind === 'formula') d.formula = `=${fromCanonical(c.f, loc())}`;
		return d;
	}

	function buildCond(d: Draft): CfCond | string {
		const [group, op] = d.cond.split(':') as [string, string | undefined];
		if (group === 'empty' || group === 'notEmpty') return { kind: group };
		if (group === 'text') return { kind: 'text', op: op as 'contains', value: d.text };
		if (group === 'date') {
			const value = d.when === 'exact' ? parseDate(d.date) : undefined;
			if (d.when === 'exact' && value === undefined) return t().cf.value;
			return { kind: 'date', op: op as 'is', when: d.when, value };
		}
		if (group === 'num') {
			const a = parseNum(d.a);
			const two = op === 'between' || op === 'notBetween';
			const b = two ? parseNum(d.b) : undefined;
			if (a === undefined || (two && b === undefined)) return t().cf.value;
			return { kind: 'number', op: op as NumOp, a, b };
		}
		const f = toCanonical(d.formula.trim().replace(/^=/, ''), loc(), isKnownFunction);
		if (!f || !tryParse(f)) return t().sheet.parseError;
		return { kind: 'formula', f };
	}

	function build(d: Draft): CfRule | string {
		const ranges = d.ranges
			.split(/[,;]/)
			.map((x) => parseRefText(x))
			.filter((g): g is Range => !!g);
		if (!ranges.length) return t().validation.invalidRange;
		const id = d.id ?? crypto.randomUUID();
		if (d.type === 'scale') {
			const pt = (x: { kind: PointKind; value: string; color: string }): ScalePoint => ({ kind: x.kind, value: x.kind === 'min' || x.kind === 'max' ? undefined : parseNum(x.value), color: x.color });
			return { id, ranges, type: 'scale', min: pt(d.min), mid: d.mid.kind === 'none' ? undefined : pt(d.mid as { kind: PointKind; value: string; color: string }), max: pt(d.max) };
		}
		const cond = buildCond(d);
		if (typeof cond === 'string') return cond;
		return { id, ranges, type: 'single', cond, style: { ...d.style } };
	}

	function apply() {
		if (!draft) return;
		const rule = build(draft);
		if (typeof rule === 'string') {
			error = rule;
			return;
		}
		const list = book.active.condFormats;
		const next = draft.id ? list.map((x) => (x.id === draft!.id ? rule : x)) : [...list, rule];
		book.setCondFormats(book.active.id, structuredClone(next));
		draft = null;
		error = '';
	}

	function remove(id: string) {
		book.setCondFormats(book.active.id, book.active.condFormats.filter((x) => x.id !== id));
		if (draft?.id === id) draft = null;
	}

	function move(i: number, d: -1 | 1) {
		const list = [...book.active.condFormats];
		const j = i + d;
		if (j < 0 || j >= list.length) return;
		[list[i], list[j]] = [list[j], list[i]];
		book.setCondFormats(book.active.id, structuredClone(list));
	}

	const swatch = (r: CfRule) =>
		r.type === 'scale'
			? `background:linear-gradient(90deg,${r.min.color},${r.mid ? `${r.mid.color},` : ''}${r.max.color})`
			: `background:${r.style.fill ?? 'transparent'};color:${r.style.color ?? 'inherit'};font-weight:${r.style.bold ? 700 : 400};font-style:${r.style.italic ? 'italic' : 'normal'};text-decoration:${[r.style.underline && 'underline', r.style.strike && 'line-through'].filter(Boolean).join(' ') || 'none'}`;
	const condText = (r: CfRule) => (r.type === 'scale' ? t().cf.scale : t().cf.conds[condKey(r.cond)]);
	const WHENS: DateWhen[] = ['today', 'tomorrow', 'yesterday', 'pastWeek', 'pastMonth', 'pastYear', 'exact'];
</script>

{#snippet colorPick(label: string, value: string | undefined, set: (v: string | undefined) => void)}
	<label class="flex items-center gap-2">
		<span class="w-28 text-xs text-muted">{label}</span>
		<input type="color" class="size-7 cursor-pointer rounded border border-line" value={value ?? '#ffffff'} oninput={(e) => set((e.currentTarget as HTMLInputElement).value)} />
		<button class="btn btn-ghost !px-1.5 !py-0.5 text-xs" aria-pressed={!value} onclick={() => set(undefined)}>{t().cf.noColor}</button>
	</label>
{/snippet}

{#snippet point(label: string, p: { kind: string; value: string; color: string }, kinds: string[], allowNone = false)}
	<div class="space-y-1">
		<span class="block text-xs text-muted">{label}</span>
		<div class="flex items-center gap-1">
			<select class="select min-w-0 flex-1" bind:value={p.kind}>
				{#if allowNone}<option value="none">{t().cf.noMid}</option>{/if}
				{#each kinds as k (k)}<option value={k}>{t().cf.points[k as PointKind]}</option>{/each}
			</select>
			{#if p.kind !== 'min' && p.kind !== 'max' && p.kind !== 'none'}<input class="input w-20" inputmode="decimal" bind:value={p.value} aria-label={t().cf.value} />{/if}
			{#if p.kind !== 'none'}<input type="color" class="size-7 shrink-0 cursor-pointer rounded border border-line" bind:value={p.color} aria-label={label} />{/if}
		</div>
	</div>
{/snippet}

<aside class="no-print flex h-full w-80 shrink-0 flex-col border-l border-line bg-surface" aria-label={t().cf.title}>
	<div class="flex items-center gap-2 border-b border-line px-3 py-2">
		<h2 class="flex-1 text-sm font-semibold">{t().cf.title}</h2>
		<button class="tb" aria-label={t().common.close} title={t().common.close} onclick={onclose}><Icon name="x" size={16} /></button>
	</div>
	<div class="flex-1 space-y-3 overflow-y-auto p-3 text-sm">
		{#if !draft}
			{#each rules as r, i (r.id)}
				<div class="flex items-center gap-2 rounded-lg border border-line p-2 hover:border-accent">
					<span class="grid h-8 w-10 shrink-0 place-items-center rounded border border-line text-xs" style={swatch(r)}>{r.type === 'single' ? '123' : ''}</span>
					<button class="min-w-0 flex-1 text-left" onclick={() => ((draft = toDraft(r)), (error = ''))}>
						<span class="block truncate">{condText(r)}</span>
						<span class="block truncate font-mono text-xs text-muted">{r.ranges.map((g) => rangeA1(g)).join(', ')}</span>
					</button>
					<div class="flex flex-col">
						<button class="tb !size-5" title={t().cf.moveUp} aria-label={t().cf.moveUp} disabled={i === 0} onclick={() => move(i, -1)}><Icon name="chevronUp" size={14} /></button>
						<button class="tb !size-5" title={t().cf.moveDown} aria-label={t().cf.moveDown} disabled={i === rules.length - 1} onclick={() => move(i, 1)}><Icon name="chevronDown" size={14} /></button>
					</div>
					<button class="tb shrink-0" title={t().cf.removeRule} aria-label={t().cf.removeRule} onclick={() => remove(r.id)}><Icon name="trash" size={16} /></button>
				</div>
			{:else}
				<p class="text-muted">{t().cf.noRules}</p>
			{/each}
			<button class="btn w-full justify-center" onclick={() => ((draft = toDraft(null)), (error = ''))}><Icon name="plus" size={16} />{t().cf.addRule}</button>
		{:else}
			{@const d = draft}
			<div class="flex rounded-lg border border-line p-0.5" role="tablist">
				<button role="tab" aria-selected={d.type === 'single'} class="flex-1 rounded-md py-1 {d.type === 'single' ? 'bg-accent-soft font-medium text-accent' : 'text-muted'}" onclick={() => (d.type = 'single')}>{t().cf.single}</button>
				<button role="tab" aria-selected={d.type === 'scale'} class="flex-1 rounded-md py-1 {d.type === 'scale' ? 'bg-accent-soft font-medium text-accent' : 'text-muted'}" onclick={() => (d.type = 'scale')}>{t().cf.scale}</button>
			</div>
			<label class="block">
				<span class="mb-1 block text-xs text-muted">{t().cf.applyTo}</span>
				<input class="input w-full font-mono" bind:value={d.ranges} />
			</label>
			{#if d.type === 'single'}
				<label class="block">
					<span class="mb-1 block text-xs text-muted">{t().cf.formatIf}</span>
					<select class="select w-full" bind:value={d.cond}>
						{#each COND_KEYS as k (k)}<option value={k}>{t().cf.conds[k]}</option>{/each}
					</select>
				</label>
				{#if d.cond.startsWith('num:')}
					<div class="flex items-center gap-2">
						<input class="input min-w-0 flex-1" inputmode="decimal" placeholder={t().cf.value} bind:value={d.a} />
						{#if d.cond === 'num:between' || d.cond === 'num:notBetween'}
							<span class="text-xs text-muted">{t().cf.and}</span>
							<input class="input min-w-0 flex-1" inputmode="decimal" placeholder={t().cf.value} bind:value={d.b} />
						{/if}
					</div>
				{:else if d.cond.startsWith('text:')}
					<input class="input w-full" placeholder={t().cf.value} bind:value={d.text} />
				{:else if d.cond.startsWith('date:')}
					<select class="select w-full" bind:value={d.when}>{#each WHENS as w (w)}<option value={w}>{t().cf.whens[w]}</option>{/each}</select>
					{#if d.when === 'exact'}<input class="input w-full" type="date" bind:value={d.date} />{/if}
				{:else if d.cond === 'formula'}
					<input class="input w-full font-mono" placeholder="=" bind:value={d.formula} />
				{/if}
				<div class="space-y-1.5 rounded-lg border border-line p-2">
					<span class="block text-xs text-muted">{t().cf.style}</span>
					<div class="flex gap-1">
						{#each [['bold', 'bold'], ['italic', 'italic'], ['underline', 'underline'], ['strike', 'strike']] as [k, icon] (k)}
							<button class="tb" aria-pressed={!!d.style[k as 'bold']} title={t().sheet[k as 'bold']} aria-label={t().sheet[k as 'bold']} onclick={() => (d.style[k as 'bold'] = !d.style[k as 'bold'])}><Icon name={icon as 'bold'} size={16} /></button>
						{/each}
						<span class="ml-auto grid min-w-12 place-items-center rounded border border-line px-2 text-xs" style={swatch({ id: '', ranges: [], type: 'single', cond: { kind: 'empty' }, style: d.style })}>123</span>
					</div>
					{@render colorPick(t().cf.textColor, d.style.color, (v) => (d.style.color = v))}
					{@render colorPick(t().cf.fill, d.style.fill, (v) => (d.style.fill = v))}
				</div>
			{:else}
				<div class="space-y-1">
					<span class="block text-xs text-muted">{t().cf.presets}</span>
					<div class="flex flex-wrap gap-1">
						{#each SCALE_PRESETS as p, i (i)}
							<button
								class="h-6 w-10 rounded border border-line"
								style="background:linear-gradient(90deg,{p.min},{p.mid ? `${p.mid},` : ''}{p.max})"
								aria-label="{t().cf.presets} {i + 1}"
								onclick={() => {
									d.min.color = p.min;
									d.max.color = p.max;
									if (p.mid) {
										d.mid.kind = d.mid.kind === 'none' ? 'percentile' : d.mid.kind;
										d.mid.color = p.mid;
									} else d.mid.kind = 'none';
								}}
							></button>
						{/each}
					</div>
				</div>
				<div class="h-4 rounded" style="background:linear-gradient(90deg,{d.min.color},{d.mid.kind !== 'none' ? `${d.mid.color},` : ''}{d.max.color})"></div>
				{@render point(t().cf.minpoint, d.min, ['min', 'number', 'percent', 'percentile'])}
				{@render point(t().cf.midpoint, d.mid, ['number', 'percent', 'percentile'], true)}
				{@render point(t().cf.maxpoint, d.max, ['max', 'number', 'percent', 'percentile'])}
			{/if}
			{#if error}<p class="text-xs text-bad" role="alert">{error}</p>{/if}
			<div class="flex justify-between gap-2 pt-1">
				{#if d.id}<button class="btn btn-ghost text-bad" onclick={() => remove(d.id!)}>{t().cf.removeRule}</button>{:else}<span></span>{/if}
				<div class="flex gap-2">
					<button class="btn" onclick={() => ((draft = null), (error = ''))}>{t().common.cancel}</button>
					<button class="btn btn-primary" onclick={apply}>{t().cf.done}</button>
				</div>
			</div>
		{/if}
	</div>
</aside>
