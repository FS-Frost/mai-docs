<script lang="ts">
	// Read aloud (like Edge): reads paragraph by paragraph from a page with the system voices (Web Speech, offline),
	// reports the paragraph being read so the viewer highlights it. Play/pause, previous/next paragraph, speed, voice.
	import { onDestroy, onMount } from 'svelte';
	import { i18n, t } from '../../i18n/index.svelte.ts';
	import { paragraphs, type Paragraph, type TextItem } from '../../pdf/model.ts';
	import Icon from '../Icon.svelte';

	type PDFDocumentProxy = import('pdfjs-dist').PDFDocumentProxy;
	let { doc, start, onspeak, onclose }: { doc: PDFDocumentProxy; start: number; onspeak: (p: { page: number; box: Paragraph['box'] } | null) => void; onclose: () => void } = $props();

	const synth = typeof speechSynthesis === 'undefined' ? null : speechSynthesis;
	let voices = $state<SpeechSynthesisVoice[]>([]);
	let voiceURI = $state(typeof localStorage === 'undefined' ? '' : (localStorage.getItem('mai.pdfVoice') ?? ''));
	let rate = $state(Number(typeof localStorage === 'undefined' ? 1 : (localStorage.getItem('mai.pdfRate') ?? 1)) || 1);
	let playing = $state(false);
	let pos = $state<{ page: number; i: number }>({ page: 1, i: 0 });
	const cache = new Map<number, Paragraph[]>();
	let token = 0;

	async function paras(page: number): Promise<Paragraph[]> {
		let p = cache.get(page);
		if (!p) {
			const tc = await (await doc.getPage(page)).getTextContent();
			p = paragraphs(tc.items as TextItem[]);
			cache.set(page, p);
		}
		return p;
	}

	function loadVoices() {
		voices = synth?.getVoices() ?? [];
		if (!voices.some((v) => v.voiceURI === voiceURI)) voiceURI = (voices.find((v) => v.lang.toLowerCase().startsWith(i18n.locale)) ?? voices.find((v) => v.default) ?? voices[0])?.voiceURI ?? '';
	}

	onMount(() => {
		pos = { page: start, i: 0 };
		loadVoices();
		synth?.addEventListener('voiceschanged', loadVoices);
		void play();
	});
	onDestroy(() => {
		token++;
		synth?.removeEventListener('voiceschanged', loadVoices);
		synth?.cancel();
		onspeak(null);
	});

	/** Speaks from `pos` on, moving to the next paragraphs and pages until stopped. */
	async function play() {
		if (!synth) return;
		const my = ++token;
		synth.cancel();
		playing = true;
		for (;;) {
			let list = await paras(pos.page);
			while (pos.i >= list.length) {
				if (pos.page >= doc.numPages) {
					playing = false;
					onspeak(null);
					return;
				}
				pos = { page: pos.page + 1, i: 0 };
				list = await paras(pos.page);
			}
			if (my !== token) return;
			const p = list[pos.i];
			onspeak({ page: pos.page, box: p.box });
			const ok = await say(p.text, my);
			if (my !== token || !ok) return;
			pos = { page: pos.page, i: pos.i + 1 };
		}
	}

	function say(text: string, my: number): Promise<boolean> {
		return new Promise((resolve) => {
			const u = new SpeechSynthesisUtterance(text);
			const v = voices.find((x) => x.voiceURI === voiceURI);
			if (v) {
				u.voice = v;
				u.lang = v.lang;
			}
			u.rate = rate;
			u.onend = () => resolve(my === token);
			u.onerror = () => resolve(false);
			synth!.speak(u);
		});
	}

	function pause() {
		token++;
		synth?.cancel();
		playing = false;
	}

	async function step(d: 1 | -1) {
		const list = await paras(pos.page);
		let { page, i } = pos;
		i += d;
		if (i < 0 && page > 1) {
			page--;
			i = Math.max(0, (await paras(page)).length - 1);
		} else if (i >= list.length && page < doc.numPages) {
			page++;
			i = 0;
		}
		pos = { page, i: Math.max(0, i) };
		void play();
	}

	function setRate(v: number) {
		rate = v;
		localStorage.setItem('mai.pdfRate', String(v));
		if (playing) void play();
	}
	function setVoice(v: string) {
		voiceURI = v;
		localStorage.setItem('mai.pdfVoice', v);
		if (playing) void play();
	}
</script>

<div class="no-print absolute bottom-4 left-1/2 z-30 flex -translate-x-1/2 items-center gap-1 rounded-full border border-line bg-surface px-2 py-1 shadow-xl" role="toolbar" aria-label={t().pdf.readAloud}>
	{#if !synth || !voices.length}
		<span class="px-2 text-xs text-muted">{synth ? t().common.loading : t().pdf.noVoices}</span>
	{/if}
	<button class="tb" title={t().pdf.prevParagraph} aria-label={t().pdf.prevParagraph} onclick={() => step(-1)}><Icon name="skipBack" size={16} /></button>
	{#if playing}
		<button class="tb" title={t().pdf.pause} aria-label={t().pdf.pause} onclick={pause}><Icon name="pause" size={18} /></button>
	{:else}
		<button class="tb" title={t().pdf.play} aria-label={t().pdf.play} onclick={() => play()}><Icon name="play" size={18} /></button>
	{/if}
	<button class="tb" title={t().pdf.nextParagraph} aria-label={t().pdf.nextParagraph} onclick={() => step(1)}><Icon name="skipFwd" size={16} /></button>
	<select class="select !h-7 !py-0 text-xs" aria-label={t().pdf.speed} value={rate} onchange={(e) => setRate(Number((e.currentTarget as HTMLSelectElement).value))}>
		{#each [0.75, 1, 1.25, 1.5, 2] as r (r)}<option value={r}>{r}×</option>{/each}
	</select>
	{#if voices.length}
		<select class="select !h-7 max-w-44 !py-0 text-xs" aria-label={t().pdf.voice} value={voiceURI} onchange={(e) => setVoice((e.currentTarget as HTMLSelectElement).value)}>
			{#each voices as v (v.voiceURI)}<option value={v.voiceURI}>{v.name} ({v.lang})</option>{/each}
		</select>
	{/if}
	<span class="px-1 text-xs text-muted tabular-nums">{t().pdf.pageShort} {pos.page}</span>
	<button class="tb" title={t().common.close} aria-label={t().common.close} onclick={onclose}><Icon name="x" size={16} /></button>
</div>
