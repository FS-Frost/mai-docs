<script lang="ts">
	// Markdown editor (decided 2026-12-06): the file is the text exactly as written. Source (CodeMirror) and rendered
	// preview side by side with scroll sync, or one of them; outline, find & replace, formatting toolbar, pasted
	// images in the app, exports (.md / .zip, HTML, .docx, print), versions, assistant and help.
	import { onDestroy, onMount, tick } from 'svelte';
	import { page as kitPage } from '$app/state';
	import { undo, redo } from '@codemirror/commands';
	import EditorHeader from '#lib/components/EditorHeader.svelte';
	import AiPanel from '#lib/components/ai/AiPanel.svelte';
	import HelpPanel from '#lib/components/HelpPanel.svelte';
	import VersionsDialog from '#lib/components/VersionsDialog.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import Menu from '#lib/components/Menu.svelte';
	import MdSource from '#lib/components/md/MdSource.svelte';
	import MdPreview from '#lib/components/md/MdPreview.svelte';
	import MdOutline from '#lib/components/md/MdOutline.svelte';
	import MdToolbar, { type MdView } from '#lib/components/md/MdToolbar.svelte';
	import { mdAdapter } from '#lib/ai/md-adapter.ts';
	import { isHelpKey } from '#lib/help/content.ts';
	import { blobIdsIn, countWords, newMdContent, type MdContent } from '#lib/md/model.ts';
	import { mdHeadings, type MdHeading } from '#lib/md/outline.ts';
	import { createRenderer, hasFence, loadHighlighter } from '#lib/md/render.ts';
	import { sanitizeHtml } from '#lib/md/sanitize.ts';
	import { i18n, t } from '#lib/i18n/index.svelte.ts';
	import { createAutosave } from '#lib/storage/autosave.svelte.ts';
	import { autoVersion } from '#lib/storage/versions.ts';
	import { putBlob, pruneBlobs, urlFor } from '#lib/storage/blobs.ts';
	import { getHandle, setHandle } from '#lib/storage/handles.ts';
	import { acquireFileLock, type FileLock } from '#lib/storage/locks.ts';
	import { cloneBlobsInto, createFile, getContent, getMeta, renameFile, saveContent, type FileMeta } from '#lib/storage/library.ts';
	import { uid } from '#lib/storage/db.ts';
	import { fileName, saveAs, writeHandle } from '#lib/files/save.ts';
	import { fileRoute } from '#lib/files/create.ts';
	import { toast } from '#lib/client/toast.svelte.ts';
	import { withBase } from '#lib/client/base.ts';
	import { goto } from '#lib/client/nav.ts';

	const id = $derived(kitPage.params.id ?? '');

	let meta = $state<FileMeta | null>(null);
	let missing = $state(false);
	let text = $state('');
	let initial = $state<string | null>(null);
	let readonly = $state(false);
	let lock: FileLock | null = null;
	let handleName = $state<string | null>(null);
	let source = $state<ReturnType<typeof MdSource>>();
	let preview = $state<ReturnType<typeof MdPreview>>();
	let cursorLine = $state(0);
	let versionsOpen = $state(false);

	// ---------- View mode (remembered; narrow screens show one pane at a time) ----------
	const VIEW_KEY = 'mai.mdView';
	let mode = $state<MdView>((typeof localStorage !== 'undefined' && (localStorage.getItem(VIEW_KEY) as MdView)) || 'split');
	let narrow = $state(false);
	const shown = $derived<MdView>(narrow && mode === 'split' ? 'editor' : mode);
	function setMode(m: MdView) {
		mode = m;
		localStorage.setItem(VIEW_KEY, m);
		void tick().then(() => (m !== 'editor' ? syncFromSource() : undefined));
	}
	onMount(() => {
		const mq = matchMedia('(max-width: 767px)');
		const up = () => (narrow = mq.matches);
		up();
		mq.addEventListener('change', up);
		return () => mq.removeEventListener('change', up);
	});

	// ---------- Side panels ----------
	let outlineOpen = $state(typeof localStorage !== 'undefined' && localStorage.getItem('mai.mdOutline') === '1');
	function toggleOutline() {
		outlineOpen = !outlineOpen;
		localStorage.setItem('mai.mdOutline', outlineOpen ? '1' : '0');
	}
	let aiOpen = $state(false);
	let helpOpen = $state(false);
	function toggleHelp() {
		helpOpen = !helpOpen;
		if (helpOpen) aiOpen = false;
		else source?.focus();
	}
	const headings = $derived(mdHeadings(text));

	// ---------- Preview rendering (debounced; app images as object URLs; highlighter loaded when needed) ----------
	let html = $state('');
	const imageUrls = new Map<string, string>();
	let highlight: ((code: string, lang: string) => string) | undefined;
	let render = createRenderer({ sanitize: sanitizeHtml, lines: true, image: (i) => imageUrls.get(i) });
	let renderTimer: ReturnType<typeof setTimeout> | undefined;
	async function refresh() {
		const src = text;
		const missingIds = blobIdsIn(src).filter((i) => !imageUrls.has(i));
		for (const i of missingIds) {
			const u = await urlFor(i);
			if (u) imageUrls.set(i, u);
		}
		if (!highlight && hasFence(src)) {
			highlight = await loadHighlighter();
			render = createRenderer({ sanitize: sanitizeHtml, lines: true, highlight, image: (i) => imageUrls.get(i) });
		}
		html = render(src);
	}
	function scheduleRender(ms = 120) {
		clearTimeout(renderTimer);
		renderTimer = setTimeout(() => void refresh(), ms);
	}

	// ---------- Scroll sync (the pane being scrolled drives the other; a programmatic scroll is ignored once) ----------
	let driver: 'source' | 'preview' | null = null;
	let driverTimer: ReturnType<typeof setTimeout> | undefined;
	function claim(who: 'source' | 'preview') {
		if (driver && driver !== who) return false;
		driver = who;
		clearTimeout(driverTimer);
		driverTimer = setTimeout(() => (driver = null), 120);
		return true;
	}
	function syncFromSource() {
		if (shown !== 'split' || !source || !preview || !claim('source')) return;
		preview.scrollToLine(source.topLine());
	}
	function syncFromPreview() {
		if (shown !== 'split' || !source || !preview || !claim('preview')) return;
		source.scrollToLine(preview.lineAtTop());
	}

	// ---------- Load / save ----------
	const autosave = createAutosave(async () => {
		if (readonly || initial === null) return;
		const content = newMdContent(text);
		meta = await saveContent(id, content);
		void autoVersion(id, content);
	});

	onMount(async () => {
		const m = await getMeta(id);
		const c = await getContent<MdContent>(id);
		if (!m || !c || m.kind !== 'md') {
			missing = true;
			return;
		}
		meta = m;
		lock = await acquireFileLock(id);
		readonly = lock.readonly;
		if (!readonly) void autoVersion(id, c);
		handleName = (await getHandle(id))?.name ?? null;
		text = c.text;
		initial = c.text;
		await refresh();
	});

	onDestroy(() => {
		autosave.destroy();
		clearTimeout(renderTimer);
		const current = text;
		if (initial !== null && !readonly) void autosave.flush().then(() => pruneBlobs(id, newMdContent(current)));
		lock?.release();
	});

	function onchange(next: string) {
		text = next;
		autosave.schedule();
		scheduleRender();
	}

	async function storeImages(files: File[]) {
		try {
			const ids: string[] = [];
			for (const f of files) {
				const bid = await putBlob(id, f);
				const u = await urlFor(bid);
				if (u) imageUrls.set(bid, u);
				ids.push(bid);
			}
			return ids;
		} catch (e) {
			toast.error(t().md.imageFailed, { detail: String((e as Error)?.message ?? e) });
			return null;
		}
	}
	function pickImage() {
		const input = document.createElement('input');
		input.type = 'file';
		input.accept = 'image/*';
		input.multiple = true;
		input.onchange = async () => {
			const files = [...(input.files ?? [])];
			const ids = await storeImages(files);
			if (!ids) return;
			const { insertImageRef } = await import('#lib/md/format.ts');
			for (const [i, bid] of ids.entries()) source?.apply((s, sel) => insertImageRef(s, sel, bid, files[i].name.replace(/\.[^.]+$/, '')));
		};
		input.click();
	}

	async function rename(title: string) {
		meta = (await renameFile(id, title)) ?? meta;
	}

	async function restoreVersion(content: unknown) {
		await autosave.flush();
		autosave.destroy();
		await saveContent(id, content);
		location.reload();
	}

	// ---------- Exports ----------
	const report = (res: FileSystemFileHandle | 'downloaded' | null, name: string) => res && toast.success(res === 'downloaded' ? t().file.downloaded(name) : t().file.savedToDisk(res.name));
	const failed = (e: unknown) => (console.error(e), toast.error(t().file.exportFailed, { detail: String((e as Error)?.message ?? e) }));

	async function exportMd() {
		if (!meta) return;
		try {
			const { mdPackage } = await import('#lib/md/export.ts');
			const base = fileName(meta.title, '');
			const { blob, zip } = await mdPackage(text, base);
			const name = fileName(meta.title, zip ? '.zip' : '.md');
			const res = await saveAs(blob, zip ? { name, mime: 'application/zip', ext: '.zip', description: 'ZIP' } : { name, mime: 'text/markdown', ext: '.md', description: 'Markdown' });
			if (res && res !== 'downloaded' && !zip) {
				await setHandle(id, res);
				handleName = res.name;
			}
			report(res, name);
			if (zip) toast.info(t().md.zipNote);
		} catch (e) {
			failed(e);
		}
	}
	async function exportHtml() {
		if (!meta) return;
		try {
			const { mdHtmlDocument } = await import('#lib/md/export.ts');
			const name = fileName(meta.title, '.html');
			report(await saveAs(new Blob([await mdHtmlDocument(text, meta.title, i18n.locale)], { type: 'text/html' }), { name, mime: 'text/html', ext: '.html', description: 'HTML' }), name);
		} catch (e) {
			failed(e);
		}
	}
	async function exportDocx() {
		if (!meta) return;
		try {
			const { mdDocx } = await import('#lib/md/export.ts');
			const name = fileName(meta.title, '.docx');
			const bytes = await mdDocx(text, meta.title, i18n.locale);
			report(await saveAs(new Blob([bytes as BlobPart], { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' }), { name, mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', ext: '.docx', description: 'Word' }), name);
		} catch (e) {
			failed(e);
		}
	}
	let printHtml = $state('');
	async function print() {
		try {
			const { mdBodyHtml } = await import('#lib/md/export.ts');
			printHtml = await mdBodyHtml(text);
			await tick();
			// Images must be loaded before the print snapshot.
			await Promise.all([...document.querySelectorAll<HTMLImageElement>('.md-print img')].map((im) => (im.complete ? null : new Promise((r) => ((im.onload = r), (im.onerror = r))))));
			window.print();
		} catch (e) {
			failed(e);
		}
	}

	/** Ctrl+S: write back to the .md it came from (nothing is lost: the text is stored as-is); otherwise Save As. */
	async function save() {
		await autosave.flush();
		const h = await getHandle(id);
		if (h && !blobIdsIn(text).length) {
			try {
				await writeHandle(h, new Blob([text], { type: 'text/markdown;charset=utf-8' }));
				toast.success(t().file.savedToDisk(h.name), { key: 'save' });
				return;
			} catch {
				/* permission denied or file gone: Save As */
			}
		}
		await exportMd();
	}

	/** New document from this text (lossy conversion; the Markdown file stays). */
	async function convertToDocument() {
		if (!meta) return;
		try {
			await autosave.flush();
			const [{ markdownToJSON }, { newDocContent }] = await Promise.all([import('#lib/docs/io/markdown.ts'), import('#lib/docs/model.ts')]);
			const docId = uid();
			const src = await cloneBlobsInto(id, docId, text);
			const doc = await createFile('doc', meta.title, newDocContent(i18n.locale, markdownToJSON(src)), { folderId: meta.folderId }, docId);
			toast.success(t().md.converted, { actions: [{ label: t().md.openDocument, run: () => void goto(fileRoute('doc', doc.id)) }] });
		} catch (e) {
			failed(e);
		}
	}

	const mdAi = mdAdapter({
		view: () => source?.getView() ?? null,
		actions: {
			export_md: () => void exportMd(),
			export_html: () => void exportHtml(),
			export_docx: () => void exportDocx(),
			print: () => void print(),
			version_history: () => (versionsOpen = true),
			convert_to_document: () => void convertToDocument(),
			toggle_outline: () => toggleOutline(),
			find_replace: () => source?.toggleSearch(true)
		}
	});

	function onKey(e: KeyboardEvent) {
		const mod = e.ctrlKey || e.metaKey;
		if (!mod || e.altKey) return;
		const k = e.key.toLowerCase();
		if (k === 's' && !e.shiftKey) {
			e.preventDefault();
			void save();
		} else if ((k === 'f' || k === 'h') && !e.shiftKey) {
			e.preventDefault();
			if (shown === 'preview') setMode(narrow ? 'editor' : 'split');
			void tick().then(() => source?.toggleSearch(k === 'h'));
		} else if (k === 'p' && !e.shiftKey) {
			e.preventDefault();
			void print();
		}
	}

	function pickHeading(h: MdHeading) {
		if (shown !== 'preview') source?.goToLine(h.line);
		preview?.scrollToLine(h.line);
	}

	const words = $derived(countWords(text));
</script>

<svelte:window onkeydown={onKey} onkeydowncapture={(e) => isHelpKey(e) && (e.preventDefault(), e.stopPropagation(), toggleHelp())} />
<svelte:head><title>{meta?.title ?? t().kind.md} — {t().app.name}</title></svelte:head>

{#if missing}
	<div class="grid h-dvh place-items-center p-6 text-center">
		<div>
			<p class="mb-4 text-muted">{t().file.notFound}</p>
			<a class="btn btn-primary" href={withBase('/')}>{t().file.backToLibrary}</a>
		</div>
	</div>
{:else}
	<div class="no-print flex h-dvh flex-col">
		<EditorHeader title={meta?.title ?? ''} kind="md" status={autosave.state.status} {readonly} onrename={rename}>
			{#snippet menus()}
				<Menu label={t().file.menuFile} align="right" triggerClass="tb gap-1 px-2" disabled={initial === null}>
					{#snippet children(close)}
						<button class="menu-item" onclick={() => (close(), save())}><Icon name="save" size={16} />{t().file.saveToDisk}{#if handleName}<span class="ml-auto pl-3 text-xs text-faint">{handleName}</span>{/if}</button>
						<button class="menu-item" onclick={() => (close(), (versionsOpen = true))}><Icon name="restore" size={16} />{t().versions.title}…</button>
						<div class="my-1 border-t border-line"></div>
						<p class="px-3 pt-1 pb-0.5 text-xs text-faint">{t().doc.exportAs}</p>
						<button class="menu-item" onclick={() => (close(), exportMd())}><Icon name="download" size={16} />{t().md.fmtMd}</button>
						<button class="menu-item" onclick={() => (close(), exportHtml())}><Icon name="download" size={16} />{t().doc.fmtHtml}</button>
						<button class="menu-item" onclick={() => (close(), exportDocx())}><Icon name="download" size={16} />{t().doc.fmtDocx}</button>
						<div class="my-1 border-t border-line"></div>
						<button class="menu-item" onclick={() => (close(), print())}><Icon name="print" size={16} />{t().file.print}<span class="ml-auto pl-3 text-xs text-faint">Ctrl+P</span></button>
						<button class="menu-item" onclick={() => (close(), convertToDocument())}><Icon name="doc" size={16} />{t().md.convert}</button>
					{/snippet}
				</Menu>
			{/snippet}
			{#snippet actions()}
				{#if !readonly}<button class="tb" title={t().ai.open} aria-label={t().ai.open} aria-pressed={aiOpen} onclick={() => ((aiOpen = !aiOpen), (helpOpen = false))}><Icon name="sparkles" /></button>{/if}
				<button class="tb" title="{t().help.open} (Ctrl+/)" aria-label={t().help.open} aria-pressed={helpOpen} onclick={toggleHelp}><Icon name="help" /></button>
				<button class="tb" title={t().doc.outline} aria-label={t().doc.outline} aria-pressed={outlineOpen} onclick={toggleOutline}><Icon name="outline" /></button>
				<button class="tb" title="{t().doc.find} (Ctrl+F)" aria-label={t().doc.find} onclick={() => (shown === 'preview' && setMode(narrow ? 'editor' : 'split'), tick().then(() => source?.toggleSearch()))}><Icon name="search" /></button>
			{/snippet}
		</EditorHeader>

		{#if initial !== null}
			<MdToolbar {mode} {readonly} onmode={setMode} onapply={(make) => source?.apply(make)} onundo={() => source?.getView() && undo(source.getView()!)} onredo={() => source?.getView() && redo(source.getView()!)} onimage={pickImage} />
		{/if}
		{#if readonly}
			<div class="border-b border-warn/40 bg-warn/10 px-4 py-1.5 text-sm text-warn">{t().file.readOnlyDetail}</div>
		{/if}

		<div class="relative flex min-h-0 flex-1">
			{#if outlineOpen}<MdOutline {headings} current={cursorLine} onpick={pickHeading} onclose={toggleOutline} />{/if}
			{#if initial !== null}
				<div class="min-w-0 flex-1 {shown === 'preview' ? 'hidden' : ''} {shown === 'split' ? 'border-r border-line' : ''}">
					<MdSource bind:this={source} text={initial} {readonly} {onchange} oncursor={(l) => (cursorLine = l)} onscroll={syncFromSource} onimages={storeImages} />
				</div>
				{#if shown !== 'editor'}
					<div class="min-w-0 flex-1">
						<MdPreview bind:this={preview} {html} onscroll={syncFromPreview} />
					</div>
				{/if}
			{/if}
			{#if aiOpen && meta && !readonly}<AiPanel fileId={id} title={meta.title} adapter={mdAi} tick={`${text.length}|${cursorLine}`} onclose={() => ((aiOpen = false), source?.focus())} />{/if}
			{#if helpOpen}<HelpPanel section="md" onclose={() => ((helpOpen = false), source?.focus())} />{/if}
		</div>

		<footer class="flex items-center gap-3 border-t border-line bg-surface px-3 py-1 pb-[max(0.25rem,env(safe-area-inset-bottom))] text-xs text-faint">
			<span>{t().doc.words(words.words)}</span>
			<span>{t().doc.chars(words.chars)}</span>
			{#if narrow && mode === 'split'}<span class="ml-auto">{t().md.narrowHint}</span>{/if}
		</footer>
	</div>
	<div class="md-print md-body" aria-hidden="true">{@html printHtml}</div>
	{#if versionsOpen && meta}
		<VersionsDialog fileId={id} kind="md" {readonly} current={() => newMdContent(text)} onrestore={restoreVersion} onclose={() => (versionsOpen = false)} />
	{/if}
{/if}
