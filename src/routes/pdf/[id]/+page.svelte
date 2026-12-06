<script lang="ts">
	// PDF file: the original stays untouched (blob); annotations, form values and page rotations are saved apart as
	// JSON (pdf/model.ts) and merged into the PDF only when it is downloaded or printed. One toolbar like Edge's.
	import { onDestroy, onMount, tick } from 'svelte';
	import { page as kitPage } from '$app/state';
	import EditorHeader from '#lib/components/EditorHeader.svelte';
	import VersionsDialog from '#lib/components/VersionsDialog.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import Menu from '#lib/components/Menu.svelte';
	import PdfViewer, { type Tool, type ViewMode } from '#lib/components/pdf/PdfViewer.svelte';
	import PdfSidebar from '#lib/components/pdf/PdfSidebar.svelte';
	import PdfReader from '#lib/components/pdf/PdfReader.svelte';
	import PdfTranslate from '#lib/components/pdf/PdfTranslate.svelte';
	import HelpPanel from '#lib/components/HelpPanel.svelte';
	import { isHelpKey } from '#lib/help/content.ts';
	import SignatureDialog from '#lib/components/pdf/SignatureDialog.svelte';
	import { HIGHLIGHT_COLORS, INK_COLORS, rotate, TEXT_SIZES, wrap, type PdfAnnot, type PdfContent, type Pt, type TextItem } from '#lib/pdf/model.ts';
	import { openPdf } from '#lib/pdf/pdfjs.ts';
	import { getBlob, putBlob, pruneBlobs } from '#lib/storage/blobs.ts';
	import { createAutosave } from '#lib/storage/autosave.svelte.ts';
	import { acquireFileLock, type FileLock } from '#lib/storage/locks.ts';
	import { autoVersion } from '#lib/storage/versions.ts';
	import { getContent, getMeta, renameFile, saveContent, type FileMeta } from '#lib/storage/library.ts';
	import { promptDialog } from '#lib/client/dialogs.svelte.ts';
	import { toast } from '#lib/client/toast.svelte.ts';
	import { withBase } from '#lib/client/base.ts';
	import { fileName, saveAs } from '#lib/files/save.ts';
	import { t } from '#lib/i18n/index.svelte.ts';

	type PDFDocumentProxy = Awaited<ReturnType<typeof openPdf>>;
	type State = { annots: PdfAnnot[]; rotation: Record<number, number> };
	const id = $derived(kitPage.params.id ?? '');

	let meta = $state<FileMeta | null>(null);
	let missing = $state(false);
	let content = $state.raw<PdfContent | null>(null);
	let doc = $state.raw<PDFDocumentProxy | null>(null);
	let original: Uint8Array | null = null;
	let password: string | undefined;
	let lock: FileLock | null = null;
	let readonly = $state(false);
	let viewer = $state<ReturnType<typeof PdfViewer>>();
	let root = $state<HTMLDivElement>();
	let tool = $state<Tool>('select');
	let hlColor = $state(HIGHLIGHT_COLORS[0]);
	let inkColor = $state(INK_COLORS[0]);
	let inkWidth = $state(2);
	let textSize = $state(14);
	let textColor = $state('#000000');
	let selected = $state<string | null>(null);
	let pageNo = $state(1);
	let pageDraft = $state('1');
	let pages = $state(0);
	let signOpen = $state(false);
	let versionsOpen = $state(false);
	let placing = $state<{ blobId: string; aspect: number } | null>(null);
	let findOpen = $state(false);
	let query = $state('');
	let matches = $state<{ current: number; total: number } | null>(null);
	let busy = $state(false);
	let sidebar = $state(typeof localStorage !== 'undefined' && localStorage.getItem('mai.pdfSidebar') === '1');
	let reading = $state(false);
	let speaking = $state<{ page: number; box: { x1: number; y1: number; x2: number; y2: number } } | null>(null);
	let translating = $state(false);
	// Help panel: one right panel at a time (it closes Translate and the other way round).
	let helpOpen = $state(false);
	function toggleHelp() {
		helpOpen = !helpOpen;
		if (helpOpen) translating = false;
	}
	let fullscreen = $state(false);

	// View settings (⚙), kept in this browser.
	const VIEW_KEY = 'mai.pdfView';
	function readView(): ViewMode {
		try {
			const v = JSON.parse(localStorage.getItem(VIEW_KEY) ?? '{}') as Partial<ViewMode>;
			return { spread: v.spread === 1 ? 1 : 0, scroll: v.scroll === 'page' ? 'page' : 'continuous', fit: v.fit === 'page-fit' ? 'page-fit' : 'page-width' };
		} catch {
			return { spread: 0, scroll: 'continuous', fit: 'page-width' };
		}
	}
	let view = $state<ViewMode>(typeof localStorage === 'undefined' ? { spread: 0, scroll: 'continuous', fit: 'page-width' } : readView());
	function setView(p: Partial<ViewMode>) {
		view = { ...view, ...p };
		localStorage.setItem(VIEW_KEY, JSON.stringify(view));
	}

	// ---------- Undo (snapshots of annotations + rotations, coalesced by key) ----------
	let past: State[] = [];
	let future: State[] = [];
	let lastKey = '';
	let lastAt = 0;
	const snap = (c: PdfContent): State => ({ annots: c.annots, rotation: c.rotation ?? {} });
	function setState(s: State) {
		if (!content) return;
		const rotChanged = JSON.stringify(s.rotation) !== JSON.stringify(content.rotation ?? {});
		content = { ...content, annots: s.annots, rotation: s.rotation };
		autosave.schedule();
		if (rotChanged) void reload();
	}
	function commitState(next: State, key?: string) {
		if (!content || readonly) return;
		const now = Date.now();
		if (!(key && key === lastKey && now - lastAt < 1500)) {
			past.push(snap(content));
			if (past.length > 100) past.shift();
		}
		lastKey = key ?? '';
		lastAt = now;
		future = [];
		setState(next);
	}
	const commit = (annots: PdfAnnot[], key?: string) => content && commitState({ annots, rotation: content.rotation ?? {} }, key);
	function undo() {
		const prev = past.pop();
		if (!prev || !content) return;
		future.push(snap(content));
		lastKey = '';
		setState(prev);
	}
	function redo() {
		const next = future.pop();
		if (!next || !content) return;
		past.push(snap(content));
		setState(next);
	}

	const autosave = createAutosave(async () => {
		if (!content || readonly || !doc) return;
		content = { ...content, fields: formValues(doc) };
		meta = await saveContent(id, content);
		void autoVersion(id, content);
	});

	/** Form values pdf.js keeps for the widgets (getAll in older builds, serializable.map in newer ones). */
	function formValues(d: PDFDocumentProxy): PdfContent['fields'] {
		const st = d.annotationStorage as unknown as { getAll?: () => Record<string, unknown> | null; serializable?: { map?: Map<string, unknown> } | Map<string, unknown> };
		const entries: [string, unknown][] = st.getAll ? Object.entries(st.getAll() ?? {}) : [...((st.serializable instanceof Map ? st.serializable : st.serializable?.map) ?? new Map()).entries()];
		const out: PdfContent['fields'] = {};
		for (const [k, v] of entries) if (v && typeof v === 'object' && !('annotationType' in v) && 'value' in v) out[k] = { value: (v as { value: unknown }).value };
		return out;
	}

	async function restoreVersion(c: unknown) {
		await autosave.flush();
		autosave.destroy();
		await saveContent(id, c);
		location.reload();
	}

	/** Opens the PDF with the rotations applied (pdf-lib), keeping the form values. */
	async function load(c: PdfContent): Promise<PDFDocumentProxy> {
		let bytes = original!;
		if (c.rotation && Object.keys(c.rotation).length) {
			const { rotatedPdf } = await import('#lib/pdf/export.ts');
			bytes = await rotatedPdf(original!, c.rotation).catch(() => original!);
		}
		const d = await openPdf(bytes, password);
		for (const [k, v] of Object.entries(c.fields)) d.annotationStorage.setValue(k, v);
		return d;
	}

	async function reload() {
		if (!content) return;
		const fields = doc ? formValues(doc) : content.fields;
		content = { ...content, fields };
		const prev = doc;
		doc = await load(content);
		void prev?.close();
	}

	onMount(async () => {
		const m = await getMeta(id);
		const c = await getContent<PdfContent>(id);
		if (!m || !c || m.kind !== 'pdf') {
			missing = true;
			return;
		}
		meta = m;
		content = c;
		lock = await acquireFileLock(id);
		readonly = lock.readonly;
		if (!readonly) void autoVersion(id, c);
		const blob = await getBlob(c.blobId);
		if (!blob) {
			missing = true;
			return;
		}
		original = new Uint8Array(await blob.arrayBuffer());
		for (;;) {
			try {
				doc = await load(c);
				break;
			} catch (e) {
				if ((e as { name?: string })?.name !== 'PasswordException') {
					toast.error(t().pdf.invalid, { detail: String((e as Error)?.message ?? e) });
					missing = true;
					return;
				}
				const p = await promptDialog(password === undefined ? t().pdf.password : `${t().pdf.wrongPassword}. ${t().pdf.password}`, '');
				if (p === null) {
					history.back();
					return;
				}
				password = p;
			}
		}
		if (await doc.getFieldObjects().catch(() => null)) toast.info(t().pdf.formsHint, { key: 'pdf-forms' });
	});

	onDestroy(() => {
		autosave.destroy();
		const c = content;
		if (c && !readonly) void autosave.flush().then(() => pruneBlobs(id, c));
		void doc?.close();
		lock?.release();
		if (document.fullscreenElement) void document.exitFullscreen();
	});

	async function rename(title: string) {
		meta = (await renameFile(id, title)) ?? meta;
	}

	// ---------- Tools ----------

	function pick(t2: Tool) {
		tool = tool === t2 && t2 !== 'select' ? 'select' : t2;
		placing = null;
	}

	async function addNote(page: number, at: Pt, rot: number) {
		tool = 'select';
		const text = await promptDialog(t().pdf.noteText, '');
		if (!text?.trim() || !content) return;
		const size = 11;
		const w = 180;
		const lines = wrap(text, w - 8, (s) => s.length * size * 0.5).length;
		const h = Math.max(24, lines * size * 1.25 + 8);
		// The box extends right and down from the click, as seen on screen.
		const [dx, dy] = rot === 90 ? [h, w] : rot === 180 ? [-w, h] : rot === 270 ? [-h, -w] : [w, -h];
		const x1 = Math.min(at.x, at.x + dx);
		const y1 = Math.min(at.y, at.y + dy);
		const box = rot === 90 || rot === 270 ? { x1, y1, x2: x1 + h, y2: y1 + w } : { x1, y1, x2: x1 + w, y2: y1 + h };
		const a: PdfAnnot = { id: crypto.randomUUID(), page, kind: 'note', color: '#e8b600', ...box, text, size, rot };
		commit([...content.annots, a]);
		selected = a.id;
	}

	async function editNote(a: Extract<PdfAnnot, { kind: 'note' | 'text' }>) {
		const text = await promptDialog(t().pdf.noteText, a.text);
		if (text === null || !content) return;
		commit(content.annots.map((x) => (x.id === a.id ? { ...a, text } : x)));
	}

	async function onSigned(png: Blob, aspect: number) {
		signOpen = false;
		const blobId = await putBlob(id, png);
		placing = { blobId, aspect };
		tool = 'place';
		toast.info(t().pdf.placeHint, { key: 'pdf-place' });
	}

	function place(page: number, at: Pt) {
		if (!placing || !content) return;
		const w = 150;
		const h = w / placing.aspect;
		const a: PdfAnnot = { id: crypto.randomUUID(), page, kind: 'image', color: '#000000', blobId: placing.blobId, x1: at.x - w / 2, y1: at.y - h / 2, x2: at.x + w / 2, y2: at.y + h / 2 };
		placing = null;
		tool = 'select';
		commit([...content.annots, a]);
		selected = a.id;
	}

	function removeSelected() {
		if (!selected || !content) return;
		commit(content.annots.filter((a) => a.id !== selected));
		selected = null;
	}

	function rotatePages(page?: number) {
		if (!content || readonly) return;
		commitState({ annots: content.annots, rotation: rotate(content.rotation, pages || content.pages, 90, page) });
	}

	function goToDraft() {
		const n = Number(pageDraft);
		if (Number.isInteger(n) && n >= 1 && n <= pages) viewer?.goTo(n);
		else pageDraft = String(pageNo);
	}

	async function toggleFullscreen() {
		if (document.fullscreenElement) await document.exitFullscreen();
		else await root?.requestFullscreen().catch(() => {});
	}

	function key(e: KeyboardEvent) {
		const t2 = e.target as HTMLElement;
		const mod = e.ctrlKey || e.metaKey;
		if (mod && e.key.toLowerCase() === 'p') {
			e.preventDefault();
			void print();
			return;
		}
		if (t2.closest('input, textarea, select, [contenteditable="true"]')) return;
		if (mod && e.key.toLowerCase() === 'z' && !e.shiftKey) {
			e.preventDefault();
			undo();
		} else if (mod && (e.key.toLowerCase() === 'y' || (e.key.toLowerCase() === 'z' && e.shiftKey))) {
			e.preventDefault();
			redo();
		} else if (mod && e.key.toLowerCase() === 'f') {
			e.preventDefault();
			findOpen = true;
		} else if (mod && (e.key === '+' || e.key === '=' || e.key === '-' || e.key === '0')) {
			e.preventDefault();
			viewer?.zoom(e.key === '-' ? 'out' : e.key === '0' ? 'reset' : 'in');
		} else if ((e.key === 'Delete' || e.key === 'Backspace') && selected && !readonly) {
			e.preventDefault();
			removeSelected();
		} else if (e.key === 'Escape') {
			if (placing) placing = null;
			tool = 'select';
			selected = null;
		} else if (e.key === 'F11') {
			e.preventDefault();
			void toggleFullscreen();
		} else if (!mod && (e.key === 'ArrowRight' || e.key === 'PageDown') && view.scroll === 'page') {
			e.preventDefault();
			viewer?.goTo(pageNo + 1);
		} else if (!mod && (e.key === 'ArrowLeft' || e.key === 'PageUp') && view.scroll === 'page') {
			e.preventDefault();
			viewer?.goTo(pageNo - 1);
		} else if (!mod && e.key === 'Home') {
			e.preventDefault();
			viewer?.goTo(1);
		} else if (!mod && e.key === 'End') {
			e.preventDefault();
			viewer?.goTo(pages);
		}
	}

	// ---------- Download / print / open ----------

	/** The original, or the PDF with the annotations, form values and rotations merged in. */
	async function pdfBytes(orig: boolean): Promise<Uint8Array> {
		await autosave.flush();
		const blob = await getBlob(content!.blobId);
		if (!blob) throw new Error('PDF missing');
		if (orig) return new Uint8Array(await blob.arrayBuffer());
		const [{ mergePdf }, { fillForms }, { loadBlobBytes }] = await Promise.all([import('#lib/pdf/export.ts'), import('#lib/pdf/pdfjs.ts'), import('#lib/files/office.ts')]);
		return mergePdf(content!, loadBlobBytes, fillForms);
	}

	/**
	 * Opens the PDF in a new tab with the browser's own viewer. The tab is opened right away (inside the click, so
	 * pop-up blockers allow it) and receives the blob: URL once the PDF is ready.
	 */
	async function openInTab(orig: boolean) {
		if (!content || !meta) return;
		const win = window.open('', '_blank');
		if (!win) return toast.warn(t().pdf.popupBlocked);
		try {
			win.document.title = meta.title;
			win.document.body.style.cssText = 'margin:0;display:grid;place-items:center;height:100vh;font:14px system-ui;color:#666';
			win.document.body.textContent = t().common.loading;
		} catch {
			/* not scriptable: just navigate it below */
		}
		try {
			const bytes = await pdfBytes(orig);
			const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: 'application/pdf' }));
			win.location.href = url;
			setTimeout(() => URL.revokeObjectURL(url), 60_000);
		} catch (e) {
			win.close();
			console.error(e);
			toast.error(t().file.exportFailed, { detail: String((e as Error)?.message ?? e) });
		}
	}

	/** Prints the merged PDF with the browser's PDF viewer in a hidden frame (new tab if the frame can't print). */
	async function print() {
		if (!content || busy) return;
		busy = true;
		try {
			const bytes = await pdfBytes(false);
			const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: 'application/pdf' }));
			document.getElementById('mai-pdf-print')?.remove();
			const frame = document.createElement('iframe');
			frame.id = 'mai-pdf-print';
			frame.style.cssText = 'position:fixed;right:0;bottom:0;width:1px;height:1px;border:0;opacity:0';
			frame.src = url;
			frame.onload = () => {
				setTimeout(() => {
					try {
						frame.contentWindow?.focus();
						frame.contentWindow?.print();
					} catch {
						window.open(url, '_blank');
					}
				}, 300);
			};
			document.body.appendChild(frame);
			setTimeout(() => URL.revokeObjectURL(url), 120_000);
		} catch (e) {
			console.error(e);
			toast.error(t().file.exportFailed, { detail: String((e as Error)?.message ?? e) });
		} finally {
			busy = false;
		}
	}

	async function download(orig: boolean) {
		if (!content || !meta || busy) return;
		busy = true;
		try {
			const bytes = await pdfBytes(orig);
			const name = fileName(meta.title, '.pdf');
			const res = await saveAs(new Blob([bytes as BlobPart], { type: 'application/pdf' }), { name, mime: 'application/pdf', ext: '.pdf', description: 'PDF' });
			if (res) toast.success(res === 'downloaded' ? t().file.downloaded(name) : t().file.savedToDisk(res.name));
		} catch (e) {
			console.error(e);
			toast.error(t().file.exportFailed, { detail: String((e as Error)?.message ?? e) });
		} finally {
			busy = false;
		}
	}

	/** Text to translate: the selection, or the current page. */
	async function translateSource() {
		const sel = window.getSelection()?.toString().trim() ?? '';
		if (sel) return { text: sel, what: 'selection' as const, page: pageNo };
		const tc = await (await doc!.getPage(pageNo)).getTextContent();
		const { paragraphs } = await import('#lib/pdf/model.ts');
		return { text: paragraphs(tc.items as TextItem[]).map((p) => p.text).join('\n\n'), what: 'page' as const, page: pageNo };
	}

	const toggleSidebar = () => {
		sidebar = !sidebar;
		localStorage.setItem('mai.pdfSidebar', sidebar ? '1' : '0');
	};
	$effect(() => {
		pageDraft = String(pageNo);
	});
</script>

<svelte:window onkeydown={key} onkeydowncapture={(e) => isHelpKey(e) && (e.preventDefault(), e.stopPropagation(), toggleHelp())} />
<svelte:document onfullscreenchange={() => (fullscreen = !!document.fullscreenElement)} />

{#snippet colors(list: string[], current: string, set: (c: string) => void)}
	<div class="flex gap-1.5 px-3 py-2">
		{#each list as c (c)}
			<button class="size-6 rounded-full border-2 {current === c ? 'border-fg' : 'border-transparent'}" style="background:{c}" title={t().pdf.color} aria-label="{t().pdf.color} {c}" aria-pressed={current === c} onclick={() => set(c)}></button>
		{/each}
	</div>
{/snippet}

{#if missing}
	<div class="grid h-dvh place-items-center p-6 text-center">
		<div>
			<p class="mb-3 text-muted">{t().file.notFound}</p>
			<a class="btn" href={withBase('/')}>{t().nav.library}</a>
		</div>
	</div>
{:else}
	<div bind:this={root} class="flex h-dvh flex-col bg-bg">
		{#if !fullscreen}
			<EditorHeader title={meta?.title ?? ''} kind="pdf" status={autosave.state.status} {readonly} onrename={rename}>
				{#snippet menus()}
					<Menu label={t().file.menuFile} align="right" disabled={!content}>
						{#snippet children(close)}
							<button class="menu-item" disabled={busy} onclick={() => (close(), download(false))}><Icon name="download" size={16} />{t().pdf.download}</button>
							<button class="menu-item" disabled={busy} onclick={() => (close(), download(true))}><Icon name="download" size={16} />{t().pdf.original}</button>
							<button class="menu-item" disabled={busy} onclick={() => (close(), print())}><Icon name="print" size={16} />{t().pdf.print}<span class="ml-auto pl-3 text-xs text-faint">Ctrl+P</span></button>
							<div class="my-1 border-t border-line"></div>
							<button class="menu-item" onclick={() => (close(), openInTab(false))}><Icon name="external" size={16} />{t().pdf.openTab}</button>
							<button class="menu-item" onclick={() => (close(), openInTab(true))}><Icon name="external" size={16} />{t().pdf.openTabOriginal}</button>
							<div class="my-1 border-t border-line"></div>
							<button class="menu-item" onclick={() => (close(), (versionsOpen = true))}><Icon name="restore" size={16} />{t().versions.title}…</button>
						{/snippet}
					</Menu>
				{/snippet}
				{#snippet actions()}
					<button class="tb" title="{t().help.open} (Ctrl+/)" aria-label={t().help.open} aria-pressed={helpOpen} onclick={toggleHelp}><Icon name="help" /></button>
				{/snippet}
			</EditorHeader>
		{/if}

		<!-- One toolbar, like Edge's PDF viewer. -->
		<div class="no-print flex flex-wrap items-center gap-0.5 border-b border-line bg-surface px-2 py-1" role="toolbar" aria-label={t().pdf.title}>
			<button class="tb" title={t().pdf.sidebar} aria-label={t().pdf.sidebar} aria-pressed={sidebar} onclick={toggleSidebar}><Icon name="panel" /></button>
			<span class="tb-sep"></span>
			{#if !readonly}
				<div class="flex items-center">
					<button class="tb !pr-0.5" title={t().pdf.highlight} aria-label={t().pdf.highlight} aria-pressed={tool === 'highlight'} onclick={() => pick('highlight')}><Icon name="highlighter" /><span class="ml-0.5 h-1 w-3 rounded-sm" style="background:{hlColor}"></span></button>
					<Menu title={t().pdf.color} triggerClass="tb !px-0.5">						{#snippet children(close)}{@render colors(HIGHLIGHT_COLORS, hlColor, (c) => ((hlColor = c), (tool = 'highlight'), close()))}{/snippet}
					</Menu>
				</div>
				<div class="flex items-center">
					<button class="tb !pr-0.5" title={t().pdf.draw} aria-label={t().pdf.draw} aria-pressed={tool === 'draw'} onclick={() => pick('draw')}><Icon name="pen" /><span class="ml-0.5 h-1 w-3 rounded-sm" style="background:{inkColor}"></span></button>
					<Menu title={t().pdf.draw} triggerClass="tb !px-0.5">						{#snippet children(close)}
							{@render colors(INK_COLORS, inkColor, (c) => ((inkColor = c), (tool = 'draw')))}
							<p class="px-3 pt-1 text-xs text-faint">{t().pdf.width}</p>
							{#each [1, 2, 4, 6] as w (w)}
								<button class="menu-item" aria-pressed={inkWidth === w} onclick={() => ((inkWidth = w), (tool = 'draw'), close())}><span class="block w-10 rounded-full" style="height:{w}px;background:{inkColor}"></span>{w} pt</button>
							{/each}
						{/snippet}
					</Menu>
				</div>
				<button class="tb" title={t().pdf.eraser} aria-label={t().pdf.eraser} aria-pressed={tool === 'erase'} onclick={() => pick('erase')}><Icon name="eraser" /></button>
				<div class="flex items-center">
					<button class="tb !pr-0.5" title={t().pdf.textBox} aria-label={t().pdf.textBox} aria-pressed={tool === 'text'} onclick={() => pick('text')}><Icon name="textT" /></button>
					<Menu title={t().pdf.textBox} triggerClass="tb !px-0.5">						{#snippet children(close)}
							{@render colors(INK_COLORS, textColor, (c) => ((textColor = c), (tool = 'text')))}
							<p class="px-3 pt-1 text-xs text-faint">{t().pdf.textSize}</p>
							<div class="grid grid-cols-3 gap-1 px-2 pb-2">
								{#each TEXT_SIZES as s (s)}<button class="btn !px-1 !py-0.5 text-xs {textSize === s ? 'btn-primary' : ''}" onclick={() => ((textSize = s), (tool = 'text'), close())}>{s}</button>{/each}
							</div>
						{/snippet}
					</Menu>
				</div>
				<button class="tb" title={t().pdf.note} aria-label={t().pdf.note} aria-pressed={tool === 'note'} onclick={() => pick('note')}><Icon name="note" /></button>
				<button class="tb" title={t().pdf.signature} aria-label={t().pdf.signature} aria-pressed={tool === 'place'} onclick={() => (signOpen = true)}><Icon name="signature" /></button>
				<button class="tb" title={t().pdf.select} aria-label={t().pdf.select} aria-pressed={tool === 'select'} onclick={() => pick('select')}><Icon name="pointer" /></button>
				<span class="tb-sep"></span>
			{/if}
			<button class="tb" title={t().pdf.readAloud} aria-label={t().pdf.readAloud} aria-pressed={reading} disabled={!doc} onclick={() => (reading = !reading)}><Icon name="speaker" /></button>
			<button class="tb" title={t().pdf.translate} aria-label={t().pdf.translate} aria-pressed={translating} disabled={!doc} onclick={() => ((translating = !translating), (helpOpen = false))}><Icon name="translate" /></button>
			<span class="tb-sep"></span>
			<button class="tb" title="{t().pdf.zoomOut} (Ctrl −)" aria-label={t().pdf.zoomOut} onclick={() => viewer?.zoom('out')}><Icon name="minus" /></button>
			<button class="tb" title="{t().pdf.zoomIn} (Ctrl +)" aria-label={t().pdf.zoomIn} onclick={() => viewer?.zoom('in')}><Icon name="plus" /></button>
			<button class="tb" title={view.fit === 'page-width' ? t().pdf.fitPage : t().pdf.fitWidth} aria-label={view.fit === 'page-width' ? t().pdf.fitPage : t().pdf.fitWidth} onclick={() => setView({ fit: view.fit === 'page-width' ? 'page-fit' : 'page-width' })}><Icon name="fullscreen" size={18} /></button>
			<span class="tb-sep"></span>
			<label class="flex items-center gap-1 text-xs text-muted">
				<input class="input w-12 !px-1 !py-0.5 text-center tabular-nums" aria-label={t().pdf.pageNumber} bind:value={pageDraft} onkeydown={(e) => e.key === 'Enter' && goToDraft()} onblur={goToDraft} onfocus={(e) => (e.currentTarget as HTMLInputElement).select()} />
				<span class="whitespace-nowrap">{t().pdf.ofPages(pages)}</span>
			</label>
			<span class="tb-sep"></span>
			{#if !readonly}<button class="tb" title={t().pdf.rotate} aria-label={t().pdf.rotate} disabled={!doc} onclick={() => rotatePages()}><Icon name="rotate" /></button>{/if}
			<Menu title={t().pdf.viewSettings} triggerClass="tb">
				{#snippet icon()}<Icon name="pages" />{/snippet}
				{#snippet children(close)}
					<p class="px-3 pt-1 pb-0.5 text-xs text-faint">{t().pdf.layout}</p>
					<button class="menu-item" aria-pressed={view.spread === 0} onclick={() => (close(), setView({ spread: 0 }))}><span class="w-4">{#if view.spread === 0}<Icon name="check" size={14} />{/if}</span>{t().pdf.onePage}</button>
					<button class="menu-item" aria-pressed={view.spread === 1} onclick={() => (close(), setView({ spread: 1 }))}><span class="w-4">{#if view.spread === 1}<Icon name="check" size={14} />{/if}</span>{t().pdf.twoPages}</button>
					<div class="my-1 border-t border-line"></div>
					<button class="menu-item" aria-pressed={view.scroll === 'continuous'} onclick={() => (close(), setView({ scroll: 'continuous' }))}><span class="w-4">{#if view.scroll === 'continuous'}<Icon name="check" size={14} />{/if}</span>{t().pdf.continuous}</button>
					<button class="menu-item" aria-pressed={view.scroll === 'page'} onclick={() => (close(), setView({ scroll: 'page' }))}><span class="w-4">{#if view.scroll === 'page'}<Icon name="check" size={14} />{/if}</span>{t().pdf.pageByPage}</button>
					<div class="my-1 border-t border-line"></div>
					<button class="menu-item" aria-pressed={view.fit === 'page-width'} onclick={() => (close(), setView({ fit: 'page-width' }))}><span class="w-4">{#if view.fit === 'page-width'}<Icon name="check" size={14} />{/if}</span>{t().pdf.fitWidth}</button>
					<button class="menu-item" aria-pressed={view.fit === 'page-fit'} onclick={() => (close(), setView({ fit: 'page-fit' }))}><span class="w-4">{#if view.fit === 'page-fit'}<Icon name="check" size={14} />{/if}</span>{t().pdf.fitPage}</button>
				{/snippet}
			</Menu>
			<span class="ml-auto"></span>
			{#if !readonly}
				<button class="tb" title={t().doc.undo} aria-label={t().doc.undo} onclick={undo}><Icon name="undo" /></button>
				<button class="tb" title={t().doc.redo} aria-label={t().doc.redo} onclick={redo}><Icon name="redo" /></button>
				<button class="tb" title={t().pdf.deleteAnnot} aria-label={t().pdf.deleteAnnot} disabled={!selected} onclick={removeSelected}><Icon name="trash" /></button>
				<span class="tb-sep"></span>
			{/if}
			<button class="tb" title="{t().pdf.find} (Ctrl+F)" aria-label={t().pdf.find} aria-pressed={findOpen} onclick={() => (findOpen = !findOpen)}><Icon name="search" /></button>
			<button class="tb" title="{t().pdf.print} (Ctrl+P)" aria-label={t().pdf.print} disabled={busy || !content} onclick={print}><Icon name="print" /></button>
			<button class="tb" title={t().pdf.download} aria-label={t().pdf.download} disabled={busy || !content} onclick={() => download(false)}><Icon name="download" /></button>
			<button class="tb" title={t().pdf.openTab} aria-label={t().pdf.openTab} disabled={!content} onclick={() => openInTab(false)}><Icon name="external" /></button>
			<button class="tb" title="{fullscreen ? t().pdf.exitFullscreen : t().pdf.fullscreen} (F11)" aria-label={fullscreen ? t().pdf.exitFullscreen : t().pdf.fullscreen} aria-pressed={fullscreen} onclick={toggleFullscreen}><Icon name="fullscreen" /></button>
		</div>

		<div class="flex min-h-0 flex-1">
			{#if sidebar && doc}
				<PdfSidebar {doc} current={pageNo} onnav={(n) => viewer?.goTo(n)} ondest={(d) => viewer?.goToDest(d)} onrotate={(n) => rotatePages(n)} onclose={toggleSidebar} />
			{/if}
			<div class="relative min-w-0 flex-1">
				{#if findOpen}
					<div class="no-print absolute top-2 right-5 z-20 flex w-[min(24rem,calc(100vw-2rem))] items-center gap-1 rounded-lg border border-line bg-surface p-2 shadow-xl" role="search">
						<!-- svelte-ignore a11y_autofocus -->
						<input
							class="input min-w-0 flex-1 !py-1"
							placeholder={t().pdf.find}
							aria-label={t().pdf.find}
							autofocus
							bind:value={query}
							oninput={() => viewer?.find(query, false)}
							onkeydown={(e) => {
								if (e.key === 'Enter') (e.preventDefault(), viewer?.find(query, true, e.shiftKey));
								else if (e.key === 'Escape') ((findOpen = false), viewer?.find('', false));
							}}
						/>
						<span class="w-24 text-center text-xs text-muted">{query && matches ? (matches.total ? `${matches.current}/${matches.total}` : t().doc.noMatches) : ''}</span>
						<button class="tb" aria-label={t().doc.previous} onclick={() => viewer?.find(query, true, true)}><Icon name="chevronUp" size={16} /></button>
						<button class="tb" aria-label={t().doc.next} onclick={() => viewer?.find(query, true)}><Icon name="chevronDown" size={16} /></button>
						<button class="tb" aria-label={t().common.close} onclick={() => ((findOpen = false), viewer?.find('', false))}><Icon name="x" size={16} /></button>
					</div>
				{/if}
				{#if doc && content}
					<PdfViewer
						bind:this={viewer}
						bind:selected
						{doc}
						annots={content.annots}
						{tool}
						color={tool === 'draw' ? inkColor : hlColor}
						{inkWidth}
						{textSize}
						{textColor}
						{view}
						{speaking}
						{readonly}
						onchange={commit}
						onfields={() => autosave.schedule()}
						onnote={addNote}
						onplace={place}
						onpage={(n, total) => ((pageNo = n), (pages = total))}
						onmatches={(current, total) => (matches = { current, total })}
						oneditnote={editNote}
					/>
					{#if reading}
						<PdfReader {doc} start={pageNo} onspeak={(p) => (speaking = p)} onclose={() => ((reading = false), (speaking = null))} />
					{/if}
				{:else}
					<div class="grid h-full place-items-center text-muted">{t().common.loading}</div>
				{/if}
			</div>
			{#if translating && doc}<PdfTranslate source={translateSource} onclose={() => (translating = false)} />{/if}
		{#if helpOpen}<HelpPanel section="pdf" onclose={() => (helpOpen = false)} />{/if}
		</div>
	</div>
{/if}

{#if signOpen}<SignatureDialog oninsert={onSigned} onclose={() => (signOpen = false)} />{/if}
{#if versionsOpen && content}
	<VersionsDialog fileId={id} kind="pdf" {readonly} current={() => (content ? $state.snapshot(content) : null)} onrestore={restoreVersion} onclose={() => (versionsOpen = false)} />
{/if}
