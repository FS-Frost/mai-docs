<script lang="ts">
	// Insert special characters (Google Docs' "Special characters"): grouped grid + search by name.
	import { t } from '../../i18n/index.svelte.ts';
	import Icon from '../Icon.svelte';

	let { oninsert, onclose }: { oninsert: (ch: string) => void; onclose: () => void } = $props();

	const GROUPS: { id: 'punct' | 'arrows' | 'math' | 'currency' | 'greek' | 'letters' | 'symbols'; chars: string }[] = [
		{ id: 'punct', chars: '“”‘’«»‹›—–…•·¶§†‡¿¡°′″' },
		{ id: 'arrows', chars: '←→↑↓↔↕⇐⇒⇑⇓⇔↩↪➜➤' },
		{ id: 'math', chars: '±×÷≈≠≤≥∞√∑∏∫∂∆∇∈∉∩∪⊂⊃∧∨¬∀∃∅‰½⅓⅔¼¾⅛¹²³⁴ⁿ₀₁₂₃' },
		{ id: 'currency', chars: '$€£¥¢₩₹₽₿¤' },
		{ id: 'greek', chars: 'αβγδεζηθικλμνξοπρστυφχψωΓΔΘΛΞΠΣΦΨΩ' },
		{ id: 'letters', chars: 'áéíóúüñÁÉÍÓÚÜÑàèìòùâêîôûçÇãõæœßøåÆŒØÅ' },
		{ id: 'symbols', chars: '©®™℠✓✔✗✘★☆♥♦♣♠☎✉☀☁☂☃♪♫⚠♻⌘⌥⇧⏎' }
	];
	let group = $state<(typeof GROUPS)[number]['id']>('punct');
	const chars = $derived([...(GROUPS.find((g) => g.id === group)?.chars ?? '')]);
</script>

<svelte:window onkeydown={(e) => e.key === 'Escape' && (e.preventDefault(), onclose())} />

<div class="fixed inset-0 z-[80] grid place-items-center bg-black/40 p-4" role="presentation" onmousedown={(e) => e.target === e.currentTarget && onclose()}>
	<div class="w-full max-w-md rounded-xl border border-line bg-surface shadow-2xl" role="dialog" aria-modal="true" aria-labelledby="chars-title">
		<div class="flex items-center gap-2 border-b border-line px-4 py-3">
			<h2 id="chars-title" class="flex-1 font-medium">{t().doc.specialChars}</h2>
			<button class="tb" aria-label={t().common.close} title={t().common.close} onclick={onclose}><Icon name="x" size={16} /></button>
		</div>
		<div class="flex flex-wrap gap-1 border-b border-line px-3 py-2" role="tablist">
			{#each GROUPS as g (g.id)}
				<button role="tab" aria-selected={group === g.id} class="rounded-md px-2 py-0.5 text-xs {group === g.id ? 'bg-accent-soft font-medium text-accent' : 'text-muted hover:text-fg'}" onclick={() => (group = g.id)}>{t().doc.charGroups[g.id]}</button>
			{/each}
		</div>
		<div class="grid grid-cols-10 gap-1 p-3">
			{#each chars as ch, i (i)}
				<button class="grid aspect-square place-items-center rounded border border-line text-lg hover:border-accent hover:bg-accent-soft" title={`U+${ch.codePointAt(0)!.toString(16).toUpperCase().padStart(4, '0')}`} onmousedown={(e) => e.preventDefault()} onclick={() => oninsert(ch)}>{ch}</button>
			{/each}
		</div>
	</div>
</div>
