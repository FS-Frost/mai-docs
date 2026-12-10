<script lang="ts">
	// Assistant side panel (all editors): conversations per file, streaming answers, quick actions and proposals
	// with a preview and Accept / Reject. The editor-specific part comes from `adapter`.
	import { onDestroy, onMount, tick, untrack } from 'svelte';
	import { ai, giveConsent, setModel } from '../../ai/settings.svelte.ts';
	import { ASK_TOOL, runTurn, trimHistory } from '../../ai/agent.ts';
	import { SvelteSet } from 'svelte/reactivity';
	import { imageParts, imageUrl, isImageFile, MAX_IMAGES, prepareImage, room, type ChatImage } from '../../ai/images.ts';
	import { defaultModel, GeminiError, listModels } from '../../ai/gemini.ts';
	import { deleteChat, listChats, newChat, saveChat, titleOf, type Chat, type ChatMsg } from '../../ai/chats.ts';
	import { mdToHtml } from '../../ai/md.ts';
	import { systemPrompt } from '../../ai/prompt.ts';
	import type { AiAdapter, PreviewItem } from '../../ai/types.ts';
	import { i18n, t } from '../../i18n/index.svelte.ts';
	import { toast } from '../../client/toast.svelte.ts';
	import { withBase } from '../../client/base.ts';
	import Icon from '../Icon.svelte';
	import Menu from '../Menu.svelte';
	import SlideView from '../slides/SlideView.svelte';
	import FormulaText from '../sheets/FormulaText.svelte';
	import { filterItems, mentionAt, type Mention, type RefItem } from '../../ai/chat-refs.ts';
	import ImageViewer from './ImageViewer.svelte';
	import { clampWidth, DEFAULT_W, dragWidth, keyWidth, maxWidth, MIN_W, readWidth, saveWidth } from '../../ai/panel-width.ts';

	/** tick: any reactive value that changes with the editor's state (selection, revision), to refresh the selection hint. */
	let { fileId, title, adapter, onclose, tick: tickDep = 0 }: { fileId: string; title: string; adapter: AiAdapter; onclose: () => void; tick?: unknown } = $props();

	let chats = $state<Chat[]>([]);
	let chat = $state<Chat>(untrack(() => newChat(fileId)));
	let input = $state('');
	let busy = $state(false);
	let streaming = $state('');
	let pendingSend = $state<string | null>(null);
	let abort: AbortController | null = null;
	let box = $state<HTMLDivElement>();
	let field = $state<HTMLTextAreaElement>();

	onMount(async () => {
		chats = await listChats(fileId);
		if (chats[0]) chat = chats[0];
		void scrollDown();
	});
	onDestroy(() => abort?.abort());

	async function scrollDown() {
		await tick();
		box?.scrollTo({ top: box.scrollHeight });
	}

	export function focus() {
		field?.focus();
	}

	/** Fills the composer (quick actions that need the user to finish the sentence). */
	export function prefill(text: string) {
		input = text;
		void tick().then(() => {
			field?.focus();
			field?.setSelectionRange(text.length, text.length);
		});
	}

	function errorText(e: unknown): string {
		if (e instanceof GeminiError) return e.kind === 'other' ? t().ai.errors.other + e.message : t().ai.errors[e.kind];
		return t().ai.errors.other + ((e as Error)?.message ?? String(e));
	}

	async function persist() {
		chat.updatedAt = Date.now();
		await saveChat($state.snapshot(chat) as Chat);
		chats = await listChats(fileId);
	}

	async function ensureModel(): Promise<string> {
		if (ai.model) return ai.model;
		const id = defaultModel(await listModels(ai.key));
		if (!id) throw new GeminiError('model', 'no models');
		setModel(id);
		return id;
	}

	/** Note for the model about proposals decided since its last answer. */
	function decisionNote(): string {
		const notes: string[] = [];
		for (const m of chat.messages) {
			if (m.role !== 'model' || !m.ops?.length || m.noted || m.status === 'pending') continue;
			notes.push(m.status === 'accepted' ? 'The user accepted and applied your previous proposal.' : m.status === 'rejected' ? 'The user rejected your previous proposal.' : 'Your previous proposal could not be applied (the file changed).');
			m.noted = true;
		}
		return notes.length ? `(${notes.join(' ')})\n\n` : '';
	}

	// ---------- Attached images (paste, drop, clip button): sent with the next message, only for the model to see ----------

	let attached = $state<ChatImage[]>([]);
	let preparing = $state(0);
	let picker = $state<HTMLInputElement>();
	let dragging = $state(false);
	let viewer = $state<{ images: ChatImage[]; index: number } | null>(null);

	// ---------- Width: drag the left edge (or ←/→ on the focused handle); double click = default; one global value ----------

	let wanted = $state(readWidth());
	let vw = $state(typeof window === 'undefined' ? 1280 : window.innerWidth);
	const width = $derived(clampWidth(wanted, vw));
	let resizing = $state(false);
	let dragFrom: { x: number; w: number } | null = null;

	function resizeDown(e: PointerEvent) {
		if (e.button !== 0) return;
		e.preventDefault();
		(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
		dragFrom = { x: e.clientX, w: width };
		resizing = true;
	}
	function resizeMove(e: PointerEvent) {
		if (dragFrom) wanted = dragWidth(dragFrom.w, dragFrom.x, e.clientX, vw);
	}
	function resizeUp() {
		if (!dragFrom) return;
		dragFrom = null;
		resizing = false;
		saveWidth(wanted);
	}
	function resizeKey(e: KeyboardEvent) {
		const w = keyWidth(width, e.key, vw);
		if (w === null) return;
		e.preventDefault();
		e.stopPropagation();
		wanted = w;
		saveWidth(w);
	}
	function resizeReset() {
		wanted = DEFAULT_W;
		saveWidth(DEFAULT_W);
	}

	async function addFiles(files: File[]) {
		const imgs = files.filter(isImageFile);
		if (imgs.length < files.length) toast.warn(t().ai.images.notImage);
		const n = room(attached.length + preparing, imgs.length);
		if (n < imgs.length) toast.warn(t().ai.images.tooMany(MAX_IMAGES));
		for (const file of imgs.slice(0, n)) {
			preparing++;
			try {
				const img = await prepareImage(file, file.name);
				if (attached.length < MAX_IMAGES) attached = [...attached, img];
			} catch {
				toast.warn(t().ai.images.unreadable);
			} finally {
				preparing--;
			}
		}
		field?.focus();
	}
	const hasFiles = (e: DragEvent) => !!e.dataTransfer && [...e.dataTransfer.types].includes('Files');
	function onPaste(e: ClipboardEvent) {
		const files = [...(e.clipboardData?.files ?? [])];
		if (!files.length) return;
		e.preventDefault();
		void addFiles(files);
	}

	export async function send(text = input) {
		const q = text.trim();
		if ((!q && !attached.length) || busy || preparing) return;
		if (!ai.key) return;
		if (!ai.consent) {
			pendingSend = q;
			return;
		}
		input = '';
		busy = true;
		streaming = '';
		// A clicked option or typed text answers the question still open (the agent sends it as its result).
		const open = openAsk();
		if (open) open.answer = q;
		multiPick.clear();
		const images = attached;
		attached = [];
		const user: ChatMsg = { role: 'user', text: q, at: Date.now(), ...(images.length ? { images } : {}) };
		chat.messages.push(user);
		if (!chat.title) chat.title = titleOf(q || t().ai.images.title);
		void scrollDown();
		abort = new AbortController();
		try {
			if (typeof navigator !== 'undefined' && navigator.onLine === false) throw new GeminiError('offline', 'offline');
			const model = await ensureModel();
			adapter.begin?.();
			const system = systemPrompt({ lang: i18n.locale === 'es' ? 'es' : 'en', app: 'Mai Docs', editor: t().ai.editors[adapter.kind], guide: adapter.guide(), context: adapter.context(), title });
			const r = await runTurn({
				key: ai.key,
				model,
				history: trimHistory($state.snapshot(chat.contents) as Chat['contents']),
				user: decisionNote() + (q || 'See the attached image(s).'),
				images: imageParts(images),
				system,
				tools: [...adapter.tools, ASK_TOOL],
				signal: abort.signal,
				onText: (s) => {
					streaming = s;
					void scrollDown();
				}
			});
			chat.contents = r.history;
			chat.messages.push({ role: 'model', text: r.text, ops: r.ops.length ? r.ops : undefined, status: r.ops.length ? 'pending' : undefined, ask: r.ask, usage: r.usage, at: Date.now() });
		} catch (e) {
			chat.messages.push({ role: 'model', text: '', error: errorText(e), at: Date.now() });
		} finally {
			busy = false;
			streaming = '';
			abort = null;
			await persist();
			void scrollDown();
		}
	}

	/** The assistant's question waiting for an answer (only the last message can have one). */
	function openAsk() {
		const last = chat.messages.at(-1);
		return last?.role === 'model' && last.ask && last.ask.answer === undefined ? last.ask : null;
	}
	/** Options ticked in a multiple-choice question. */
	const multiPick = new SvelteSet<string>();

	function decide(m: ChatMsg, ok: boolean) {
		if (!m.ops) return;
		if (!ok) m.status = 'rejected';
		else {
			const err = adapter.apply(m.ops);
			m.status = err ? 'stale' : 'accepted';
			if (err) toast.warn(`${t().ai.stale}: ${err}`);
			else toast.success(t().ai.applied);
		}
		void persist();
	}

	async function startNew() {
		abort?.abort();
		chat = newChat(fileId);
		input = '';
		field?.focus();
	}

	async function open(c: Chat) {
		abort?.abort();
		chat = c;
		void scrollDown();
	}

	async function remove(c: Chat) {
		await deleteChat(c.id);
		chats = await listChats(fileId);
		if (c.id === chat.id) chat = chats[0] ?? newChat(fileId);
	}

	// ---------- Cell references (sheets): "@" suggestions, picking on the grid, colored references ----------

	const refs = $derived(adapter.refs);
	let caret = $state(0);
	let scrollTop = $state(0);
	/** "@" whose list was closed with Esc (its index), so it stays closed while the user keeps typing. */
	let dismissed = $state(-1);
	/** Text range being replaced by a grid pick in progress (the "@…" first, then the reference). */
	let pickSpan = $state.raw<{ from: number; to: number } | null>(null);
	let active = $state(0);
	const trackCaret = () => field && (caret = field.selectionStart ?? 0);

	const mention = $derived.by((): Mention | null => {
		if (!refs || busy) return null;
		const m = mentionAt(input, caret);
		return m && m.from !== dismissed ? m : null;
	});
	const refItems = $derived.by((): RefItem[] => (mention && refs ? (void tickDep, filterItems(refs.items(), mention.query)) : []));
	$effect(() => {
		void refItems;
		active = 0;
	});

	function placeCaret(at: number) {
		caret = at;
		void tick().then(() => {
			field?.focus();
			field?.setSelectionRange(at, at);
		});
	}

	function chooseRef(item: RefItem) {
		const m = mention;
		if (!m) return;
		const after = input.slice(m.to);
		const sep = /^\s/.test(after) ? '' : ' ';
		input = input.slice(0, m.from) + item.insert + sep + after;
		placeCaret(m.from + item.insert.length + sep.length);
	}

	/** Grid pick: the reference replaces the "@…" (and then itself while the drag grows); done = pointer released. */
	function onGridRef(ref: string, done: boolean) {
		const span = pickSpan ?? (mention ? { from: mention.from, to: mention.to } : null);
		if (!span) return;
		const after = input.slice(span.to);
		input = input.slice(0, span.from) + ref + after;
		pickSpan = done ? null : { from: span.from, to: span.from + ref.length };
		if (done) {
			const sep = /^\s/.test(after) ? '' : ' ';
			input = input.slice(0, span.from + ref.length) + sep + after;
			placeCaret(span.from + ref.length + sep.length);
		}
	}

	// Pick mode while an "@" is open (or a pick drag is running); references outlined on the grid.
	$effect(() => {
		const r = refs;
		if (!r) return;
		r.pick(mention || pickSpan ? onGridRef : null);
	});
	$effect(() => {
		refs?.mark(input);
	});
	onDestroy(() => {
		refs?.pick(null);
		refs?.mark('');
	});

	function key(e: KeyboardEvent) {
		if (mention && (e.key === 'Escape' || (refItems.length && ['ArrowDown', 'ArrowUp', 'Tab', 'Enter'].includes(e.key)))) {
			e.preventDefault();
			e.stopPropagation();
			if (e.key === 'Escape') dismissed = mention.from;
			else if (e.key === 'ArrowDown') active = (active + 1) % refItems.length;
			else if (e.key === 'ArrowUp') active = (active - 1 + refItems.length) % refItems.length;
			else chooseRef(refItems[active]);
			return;
		}
		if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
			e.preventDefault();
			void send();
		}
	}

	const sel = $derived((void tickDep, adapter.selection()));
</script>

<svelte:window onresize={() => (vw = window.innerWidth)} />

<aside
	class="no-print relative flex max-w-full shrink-0 flex-col border-l border-line bg-surface"
	style:width="{width}px"
	aria-label={t().ai.title}
	ondragover={(e) => {
		if (!hasFiles(e) || !ai.key) return;
		e.preventDefault();
		e.stopPropagation();
		dragging = true;
	}}
	ondragleave={(e) => !(e.currentTarget as HTMLElement).contains(e.relatedTarget as Node) && (dragging = false)}
	ondrop={(e) => {
		dragging = false;
		if (!hasFiles(e) || !ai.key) return;
		e.preventDefault();
		e.stopPropagation();
		void addFiles([...(e.dataTransfer?.files ?? [])]);
	}}
>
	<!-- Resize handle on the left edge: a grip always visible, accent line + ↔ cursor on hover/drag. Hidden on narrow screens (the panel takes the full width there). -->
	<!-- A focusable separator is an ARIA widget (window splitter); Svelte's lint does not know that. -->
	<!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
	<div
		class="group absolute inset-y-0 -left-1.5 z-20 hidden w-3 cursor-col-resize touch-none sm:block focus-visible:outline-none"
		role="separator"
		aria-orientation="vertical"
		aria-label={t().ai.resize}
		title={t().ai.resize}
		aria-valuenow={width}
		aria-valuemin={MIN_W}
		aria-valuemax={maxWidth(vw)}
		tabindex="0"
		data-ai-resize
		onpointerdown={resizeDown}
		onpointermove={resizeMove}
		onpointerup={resizeUp}
		onpointercancel={resizeUp}
		ondblclick={resizeReset}
		onkeydown={resizeKey}
	>
		<div class="absolute inset-y-0 left-1/2 w-0.5 -translate-x-1/2 transition-colors {resizing ? 'bg-accent' : 'group-hover:bg-accent group-focus-visible:bg-accent'}"></div>
		<div class="absolute top-1/2 left-1/2 flex h-8 w-2 -translate-x-1/2 -translate-y-1/2 justify-between rounded-full border border-line bg-surface px-px py-1.5 shadow-sm {resizing ? 'border-accent' : 'group-hover:border-accent group-focus-visible:border-accent'}" aria-hidden="true">
			<span class="w-px rounded bg-muted"></span><span class="w-px rounded bg-muted"></span>
		</div>
	</div>
	{#if resizing}<div class="fixed inset-0 z-50 cursor-col-resize" aria-hidden="true"></div>{/if}
	{#if dragging}
		<div class="pointer-events-none absolute inset-2 z-30 grid place-items-center rounded-lg border-2 border-dashed border-accent bg-accent-soft/80 text-sm font-medium text-accent">{t().ai.images.drop}</div>
	{/if}
	{#if viewer}<ImageViewer images={viewer.images} index={viewer.index} onclose={() => (viewer = null)} />{/if}
	<div class="flex items-center gap-1 border-b border-line px-3 py-2">
		<Icon name="sparkles" size={16} />
		<h2 class="min-w-0 flex-1 truncate text-sm font-semibold" title={chat.title || t().ai.untitled}>{chat.title || t().ai.title}</h2>
		<button class="tb" title={t().ai.newChat} aria-label={t().ai.newChat} onclick={startNew}><Icon name="plus" size={16} /></button>
		<Menu title={t().ai.chats} triggerClass="tb" align="right" disabled={!chats.length}>
			{#snippet icon()}<Icon name="restore" size={16} />{/snippet}
			{#snippet children(close)}
				<div class="max-h-80 w-72 overflow-y-auto">
					{#each chats as c (c.id)}
						<div class="flex items-center">
							<button class="menu-item min-w-0 flex-1" aria-current={c.id === chat.id} onclick={() => (close(), open(c))}><span class="truncate">{c.title || t().ai.untitled}</span></button>
							<button class="tb !p-1 hover:text-bad" title={t().ai.deleteChat} aria-label={t().ai.deleteChat} onclick={() => remove(c)}><Icon name="trash" size={14} /></button>
						</div>
					{/each}
				</div>
			{/snippet}
		</Menu>
		<button class="tb" title={t().common.close} aria-label={t().common.close} onclick={onclose}><Icon name="x" size={16} /></button>
	</div>

	{#if !ai.key}
		<div class="m-3 rounded-lg border border-line bg-surface-2 p-3 text-sm">
			<p class="mb-2">{t().ai.noKey}</p>
			<a class="btn btn-primary !py-1" href={withBase('/settings#ai')}><Icon name="settings" size={14} />{t().ai.goSettings}</a>
		</div>
	{:else}
		<div bind:this={box} class="min-h-0 flex-1 space-y-3 overflow-y-auto p-3 text-sm [scrollbar-width:thin]" aria-live="polite">
			{#if !chat.messages.length}
				<p class="text-muted">{t().ai.empty}</p>
				<p class="pt-1 text-xs font-medium text-faint">{t().ai.quick}</p>
				<div class="flex flex-wrap gap-1.5">
					{#each adapter.quick() as q (q.id)}
						<button class="rounded-full border border-line px-2.5 py-1 text-xs hover:bg-surface-2 disabled:opacity-50" disabled={busy || (q.needsSelection && !sel)} onclick={() => (q.prompt.endsWith(' ') ? prefill(q.prompt) : send(q.prompt))}>{q.label}</button>
					{/each}
				</div>
			{/if}
			{#each chat.messages as m, i (i)}
				{#if m.role === 'user'}
					<div class="ml-8 rounded-lg bg-accent-soft px-3 py-2 whitespace-pre-wrap">
						{#if m.images?.length}
							<div class="flex flex-wrap gap-1.5 {m.text ? 'mb-1.5' : ''}">
								{#each m.images as img, k (k)}
									<button class="overflow-hidden rounded ring-1 ring-line" title={img.name ?? t().ai.images.title} aria-label={img.name ?? t().ai.images.title} onclick={() => (viewer = { images: m.images ?? [], index: k })}><img src={imageUrl(img)} alt={img.name ?? ''} class="block h-16 max-w-[8rem] object-cover" /></button>
								{/each}
							</div>
						{/if}{m.text}
					</div>
				{:else}
					<div class="mr-4">
						{#if m.error}
							<p class="rounded-lg border border-bad/40 bg-bad/10 px-3 py-2 text-bad">{m.error}</p>
						{:else if m.text}
							<div class="ai-md">{@html mdToHtml(m.text)}</div>
						{/if}
						{#if m.ask}
							{@const q = m.ask}
							{@const live = q.answer === undefined && i === chat.messages.length - 1 && !busy}
							{@const chosen = q.answer === undefined ? [] : q.multi ? q.answer.split(', ') : [q.answer]}
							<div class="mt-2" role="group" aria-label={q.question} data-ask>
								<p class="mb-1.5 font-medium">{q.question}</p>
								<div class="flex flex-wrap gap-1.5">
									{#each q.options as o (o)}
										{#if q.multi}
											<label class="flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs {chosen.includes(o) ? 'border-accent bg-accent-soft' : 'border-line'} {live ? 'cursor-pointer hover:bg-surface-2' : 'opacity-70'}">
												<input type="checkbox" class="accent-[var(--c-accent)]" disabled={!live} checked={live ? multiPick.has(o) : chosen.includes(o)} onchange={(e) => ((e.currentTarget as HTMLInputElement).checked ? multiPick.add(o) : multiPick.delete(o))} />{o}
											</label>
										{:else}
											<button class="rounded-full border px-2.5 py-1 text-xs {chosen.includes(o) ? 'border-accent bg-accent-soft' : 'border-line'} {live ? 'hover:bg-surface-2' : 'opacity-70'}" disabled={!live} aria-pressed={chosen.includes(o)} onclick={() => send(o)}>{o}</button>
										{/if}
									{/each}
									{#if live}
										{#if q.multi}
											<button class="btn btn-primary !py-0.5 text-xs" disabled={!multiPick.size} onclick={() => send(q.options.filter((o) => multiPick.has(o)).join(', '))}>{t().ai.ask.send}</button>
										{/if}
										<button class="rounded-full border border-dashed border-line px-2.5 py-1 text-xs text-muted hover:bg-surface-2" onclick={() => field?.focus()}>{t().ai.ask.other}</button>
									{:else if q.answer !== undefined && !q.options.includes(q.answer) && !(q.multi && chosen.every((c) => q.options.includes(c)))}
										<span class="rounded-full border border-accent bg-accent-soft px-2.5 py-1 text-xs">{q.answer}</span>
									{/if}
								</div>
							</div>
						{/if}
						{#if m.ops?.length}
							<div class="mt-2 rounded-lg border {m.status === 'pending' ? 'border-accent' : 'border-line'} p-2">
								<p class="mb-1.5 text-xs font-medium text-muted">{t().ai.proposal}</p>
								{#each m.status === 'pending' ? adapter.preview(m.ops) : m.ops.map((o): PreviewItem => ({ title: o.summary })) as p, k (k)}
									<div class="mb-2 last:mb-0">
										<p class="text-xs font-medium">{p.title}</p>
										{#if p.before}<p class="mt-0.5 line-clamp-6 rounded bg-bad/10 px-2 py-1 text-xs whitespace-pre-wrap line-through decoration-bad/60">{p.before}</p>{/if}
										{#if p.after}<p class="mt-0.5 line-clamp-[12] rounded bg-accent/10 px-2 py-1 text-xs whitespace-pre-wrap">{p.after}</p>{/if}
										{#if p.cells?.length}
											<table class="mt-1 w-full text-xs">
												<tbody>
													{#each p.cells.slice(0, 40) as c (c.addr)}
														<tr class="border-t border-line"><td class="pr-2 font-mono text-faint">{c.addr}</td><td class="pr-2 text-muted line-through">{c.before}</td><td class="font-mono">{c.after}</td></tr>
													{/each}
												</tbody>
											</table>
											{#if p.cells.length > 40}<p class="text-xs text-faint">+{p.cells.length - 40}</p>{/if}
										{/if}
										{#if p.slides}
											<div class="mt-1 flex flex-wrap gap-1.5">
												{#each p.slides.slides as s (s.id)}
													<div class="overflow-hidden rounded ring-1 ring-line"><SlideView content={p.slides.content} slide={s} scale={150 / p.slides.content.size.w} thumb /></div>
												{/each}
											</div>
										{/if}
									</div>
								{/each}
								{#if m.status === 'pending'}
									<div class="mt-2 flex gap-2">
										<button class="btn btn-primary !py-1" onclick={() => decide(m, true)}><Icon name="check" size={14} />{t().ai.accept}</button>
										<button class="btn !py-1" onclick={() => decide(m, false)}>{t().ai.reject}</button>
									</div>
								{:else}
									<p class="mt-1 text-xs {m.status === 'accepted' ? 'text-accent' : 'text-faint'}">{m.status === 'accepted' ? t().ai.accepted : m.status === 'rejected' ? t().ai.rejected : t().ai.stale}</p>
								{/if}
							</div>
						{/if}
						{#if m.usage?.total}<p class="mt-1 text-[0.7rem] text-faint">{t().ai.tokens(m.usage.total)}</p>{/if}
					</div>
				{/if}
			{/each}
			{#if busy}
				<div class="mr-4">
					{#if streaming}<div class="ai-md">{@html mdToHtml(streaming)}</div>{:else}<p class="animate-pulse text-muted">{t().ai.thinking}</p>{/if}
				</div>
			{/if}
		</div>

		{#if pendingSend !== null}
			<div class="m-3 mt-0 rounded-lg border border-accent/50 bg-surface-2 p-3 text-sm" role="dialog" aria-label={t().ai.consentTitle}>
				<p class="mb-1 font-medium">{t().ai.consentTitle}</p>
				<p class="mb-2 text-muted">{t().ai.consentText}</p>
				<div class="flex gap-2">
					<button
						class="btn btn-primary !py-1"
						onclick={() => {
							const q = pendingSend!;
							pendingSend = null;
							giveConsent();
							void send(q);
						}}>{t().ai.consentAccept}</button
					>
					<button class="btn !py-1" onclick={() => (pendingSend = null)}>{t().common.cancel}</button>
				</div>
			</div>
		{/if}

		<div class="border-t border-line p-2">
			{#if mention}
				<p class="mb-1 truncate px-1 text-[0.7rem] text-accent" role="status">{t().ai.refs.picking}</p>
			{:else}
				<p class="mb-1 truncate px-1 text-[0.7rem] text-faint" title={refs ? t().ai.refs.hint : undefined}>{sel || t().ai.selectionNone} · {ai.model}</p>
			{/if}
			{#if attached.length || preparing}
				<div class="mb-1.5 flex flex-wrap gap-1.5 px-1" data-attached>
					{#each attached as img, k (k)}
						<div class="relative">
							<button class="block rounded" title={img.name ?? t().ai.images.title} aria-label={img.name ?? t().ai.images.title} onclick={() => (viewer = { images: attached, index: k })}><img src={imageUrl(img)} alt={img.name ?? ''} class="block h-12 max-w-[6rem] rounded object-cover ring-1 ring-line" /></button>
							<button class="absolute -top-1.5 -right-1.5 grid size-5 place-items-center rounded-full border border-line bg-surface text-muted shadow-sm hover:text-bad" title={t().ai.images.remove} aria-label={t().ai.images.remove} onclick={() => (attached = attached.filter((_, j) => j !== k))}><Icon name="x" size={12} /></button>
						</div>
					{/each}
					{#if preparing}<div class="grid h-12 w-12 animate-pulse place-items-center rounded bg-surface-2 text-xs text-faint">…</div>{/if}
				</div>
			{/if}
			<div class="relative flex items-end gap-1">
				<button class="btn !px-2" title={t().ai.images.attach(MAX_IMAGES)} aria-label={t().ai.images.attach(MAX_IMAGES)} disabled={busy || attached.length >= MAX_IMAGES} onclick={() => picker?.click()}><Icon name="image" size={16} /></button>
				<input bind:this={picker} type="file" accept="image/png,image/jpeg,image/webp,image/gif,image/bmp" multiple class="hidden" onchange={(e) => {
					const el = e.currentTarget as HTMLInputElement;
					void addFiles([...(el.files ?? [])]);
					el.value = '';
				}} />
				{#if mention && refItems.length}
					<div class="menu absolute right-10 bottom-full left-0 z-20 mb-1 max-h-64 overflow-y-auto" role="listbox" aria-label={t().ai.refs.list} data-ref-list>
						{#each refItems as it, i (it.kind + it.label + it.insert)}
							<button
								class="menu-item w-full"
								role="option"
								aria-selected={i === active}
								class:bg-surface-2={i === active}
								onmousedown={(e) => e.preventDefault()}
								onclick={() => chooseRef(it)}
								onmouseenter={() => (active = i)}
							>
								<span class="min-w-0 flex-1 truncate">{it.label}</span>
								<span class="shrink-0 font-mono text-xs text-faint">{it.detail}</span>
							</button>
						{/each}
					</div>
				{/if}
				<div class="relative min-w-0 flex-1">
					{#if refs && input}
						<FormulaText text={input} prose class="input pointer-events-none absolute inset-0 overflow-hidden !border-transparent !py-1.5 text-sm break-words whitespace-pre-wrap" style="padding-top:calc(0.375rem - {scrollTop}px)" />
					{/if}
					<textarea
						bind:this={field}
						bind:value={input}
						rows="2"
						class="input relative block max-h-40 min-h-[2.5rem] w-full resize-none !py-1.5 text-sm [field-sizing:content] {refs && input ? '!bg-transparent text-transparent caret-fg' : ''}"
						placeholder={t().ai.placeholder}
						aria-label={t().ai.placeholder}
						aria-autocomplete={refs ? 'list' : undefined}
						onkeydown={key}
						onpaste={onPaste}
						oninput={trackCaret}
						onkeyup={trackCaret}
						onclick={trackCaret}
						onselect={trackCaret}
						onblur={() => !pickSpan && (dismissed = mention?.from ?? dismissed)}
						onfocus={() => ((dismissed = -1), trackCaret())}
						onscroll={(e) => (scrollTop = (e.currentTarget as HTMLTextAreaElement).scrollTop)}
					></textarea>
				</div>
				{#if busy}
					<button class="btn !px-2" title={t().ai.stop} aria-label={t().ai.stop} onclick={() => abort?.abort()}><Icon name="stop" size={16} /></button>
				{:else}
					<button class="btn btn-primary !px-2" title={t().ai.send} aria-label={t().ai.send} disabled={(!input.trim() && !attached.length) || preparing > 0} onclick={() => send()}><Icon name="send" size={16} /></button>
				{/if}
			</div>
		</div>
	{/if}
</aside>
