<script lang="ts">
	// Slide sorter (View → Slide sorter): every slide as a big thumbnail grouped by section. Drag a slide to
	// reorder it (dropping on a section header puts it first in that section), drag a section header to move the
	// whole section; click selects, double click (or Enter) opens it in the editor.
	import type { Deck } from '../../slides/deck.svelte.ts';
	import { toast } from '../../client/toast.svelte.ts';
	import { t } from '../../i18n/index.svelte.ts';
	import Icon from '../Icon.svelte';
	import SlideView from './SlideView.svelte';
	import { addSection, removeSection, renameSection, sectionLabel } from './sections.ts';

	let { deck, readonly = false, onopen }: { deck: Deck; readonly?: boolean; onopen: () => void } = $props();

	const W = 220;
	const scale = $derived(W / deck.content.size.w);
	let drag = $state<{ kind: 'slide' | 'section'; i: number } | null>(null);
	let dropAt = $state<number | null>(null);
	let grid = $state<HTMLElement>();

	function drop(at: number, toSectionStart = false) {
		if (!drag || readonly) return;
		if (drag.kind === 'section') {
			const target = deck.sections.find((s) => s.start <= at && at <= s.end);
			deck.moveSection(drag.i, target ? target.start : deck.content.slides.length);
		} else {
			// Dropping on a slide puts the dragged one before it; on a section header, first in that section.
			deck.moveSlideBefore(drag.i, at, toSectionStart);
		}
		drag = null;
		dropAt = null;
	}

	function key(e: KeyboardEvent) {
		const n = deck.content.slides.length;
		const cols = Math.max(1, Math.floor((grid?.clientWidth ?? W) / (W + 24)));
		const d = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: cols, ArrowUp: -cols } as Record<string, number>;
		if (d[e.key]) {
			e.preventDefault();
			deck.go(Math.max(0, Math.min(n - 1, deck.current + d[e.key])));
		} else if (e.key === 'Enter') {
			e.preventDefault();
			onopen();
		} else if ((e.key === 'Delete' || e.key === 'Backspace') && !readonly) {
			e.preventDefault();
			if (!deck.deleteSlide(deck.current)) toast.warn(t().slides.lastSlide);
		} else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd' && !readonly) {
			e.preventDefault();
			deck.duplicateSlide();
		}
	}

	$effect(() => {
		void deck.current;
		grid?.querySelector(`[data-sorter="${deck.current}"]`)?.scrollIntoView({ block: 'nearest' });
	});
</script>

<!-- Arrow keys move the selection; each slide has its own button. -->
<!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
<div bind:this={grid} class="h-full overflow-y-auto bg-surface-2 p-4 outline-none [scrollbar-width:thin]" tabindex="0" onkeydown={key} role="region" aria-label={t().slides.sorter}>
	{#each deck.sections as sec (deck.content.slides[sec.start].id)}
		<section class="mb-4">
			{#if sec.name !== null}
				<header
					role="group"
					aria-label={sectionLabel(sec.name)}
					class="mb-2 flex items-center gap-2 rounded px-1 py-0.5 text-sm font-medium {dropAt === -1 - sec.start ? 'bg-sel' : ''}"
					draggable={!readonly}
					ondragstart={(e) => {
						drag = { kind: 'section', i: sec.start };
						e.dataTransfer?.setData('text/plain', `section:${sec.start}`);
					}}
					ondragover={(e) => {
						if (!drag) return;
						e.preventDefault();
						dropAt = -1 - sec.start;
					}}
					ondragend={() => ((drag = null), (dropAt = null))}
					ondrop={(e) => (e.preventDefault(), drop(sec.start, true))}
					data-section={sec.start}
				>
					<span class="truncate">{sectionLabel(sec.name)}</span>
					<span class="text-xs font-normal text-faint">{t().slides.slideCount(sec.end - sec.start + 1)}</span>
					{#if !readonly}
						<button class="tb !p-1" title={t().slides.renameSection} aria-label={t().slides.renameSection} onclick={() => renameSection(deck, sec.start)}><Icon name="rename" size={14} /></button>
						<button class="tb !p-1" title={t().slides.removeSection} aria-label={t().slides.removeSection} onclick={() => removeSection(deck, sec.start)}><Icon name="x" size={14} /></button>
					{/if}
				</header>
			{/if}
			<ol class="flex flex-wrap gap-6">
				{#each deck.content.slides.slice(sec.start, sec.end + 1) as s, k (s.id)}
					{@const i = sec.start + k}
					<li
						data-sorter={i}
						class="flex flex-col items-center gap-1 {dropAt === i && drag?.kind === 'slide' && drag.i !== i ? 'border-l-4 border-accent pl-1' : 'border-l-4 border-transparent pl-1'}"
						draggable={!readonly}
						ondragstart={(e) => {
							drag = { kind: 'slide', i };
							e.dataTransfer?.setData('text/plain', String(i));
						}}
						ondragover={(e) => {
							if (!drag) return;
							e.preventDefault();
							dropAt = i;
						}}
						ondragend={() => ((drag = null), (dropAt = null))}
						ondrop={(e) => (e.preventDefault(), drop(i))}
					>
						<button
							class="relative block rounded border-2 {i === deck.current ? 'border-accent' : 'border-transparent hover:border-line'} {s.hidden ? 'opacity-50' : ''}"
							aria-label={t().slides.slideOf(i + 1, deck.content.slides.length)}
							aria-current={i === deck.current}
							onclick={() => deck.go(i)}
							ondblclick={() => (deck.go(i), onopen())}
						>
							<div class="pointer-events-none overflow-hidden rounded-sm bg-surface ring-1 ring-line">
								<SlideView content={deck.content} slide={s} {scale} thumb />
							</div>
							{#if s.hidden}<span class="absolute right-1 bottom-1 rounded bg-black/60 p-0.5 text-white" title={t().slides.hidden}><Icon name="eyeOff" size={12} /></span>{/if}
						</button>
						<span class="flex items-center gap-1 text-xs text-muted tabular-nums">
							{i + 1}
							{#if !readonly && i === deck.current && s.section === undefined}
								<button class="tb !p-0.5 text-xs" title={t().slides.addSection} aria-label={t().slides.addSection} onclick={() => addSection(deck, i)}><Icon name="plus" size={12} /></button>
							{/if}
						</span>
					</li>
				{/each}
				{#if drag?.kind === 'slide' && sec.end === deck.content.slides.length - 1}
					<!-- Drop target after the last slide. -->
					<li
						class="w-8 self-stretch {dropAt === sec.end + 1 ? 'border-l-4 border-accent' : ''}"
						ondragover={(e) => (e.preventDefault(), (dropAt = sec.end + 1))}
						ondrop={(e) => (e.preventDefault(), drop(sec.end + 1))}
					></li>
				{/if}
			</ol>
		</section>
	{/each}
</div>
