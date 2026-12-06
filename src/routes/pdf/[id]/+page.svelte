<script lang="ts">
	// PDF file: the original stays untouched (blob); annotations and form values are saved apart as JSON
	// (pdf/model.ts) and merged into the PDF only when it is downloaded.
	import { onDestroy, onMount } from 'svelte';
	import { page as kitPage } from '$app/state';
	import EditorHeader from '#lib/components/EditorHeader.svelte';
	import VersionsDialog from '#lib/components/VersionsDialog.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import Menu from '#lib/components/Menu.svelte';
	import PdfViewer, { type Tool } from '#lib/components/pdf/PdfViewer.svelte';
	import SignatureDialog from '#lib/components/pdf/SignatureDialog.svelte';
	import { HIGHLIGHT_COLORS, INK_COLORS, wrap, type PdfAnnot, type PdfContent, type Pt } from '#lib/pdf/model.ts';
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
	const id = $derived(kitPage.params.id ?? '');

	let meta = $state<FileMeta | null>(null);
	let missing = $state(false);
	let content = $state.raw<PdfContent | null>(null);
	let doc = $state.raw<PDFDocumentProxy | null>(null);
	let lock: FileLock | null = null;
	let readonly = $state(false);
	let viewer = $state<ReturnType<typeof PdfViewer>>();
	let tool = $state<Tool>('select');
	let hlColor = $state(HIGHLIGHT_COLORS[0]);
	let inkColor = $state(INK_COLORS[0]);
	let inkWidth = $state(2);
	let selected = $state<string | null>(null);
	let pageNo = $state(1);
	let pages = $state(0);
	let signOpen = $state(false);
	let versionsOpen = $state(false);
	let placing = $state<{ blobId: string; aspect: number } | null>(null);
	let findOpen = $state(false);
	let query = $state('');
	let matches = $state<{ current: number; total: number } | null>(null);
	let busy = $state(false);

	// ---------- Undo (snapshots of the annotation list, coalesced by key) ----------
	let past: PdfAnnot[][] = [];
	let future: PdfAnnot[][] = [];
	let lastKey = '';
	let lastAt = 0;
	function commit(next: PdfAnnot[], key?: string) {
		if (!content || readonly) return;
		const now = Date.now();
		if (!(key && key === lastKey && now - lastAt < 1500)) {
			past.push(content.annots);
			if (past.length > 100) past.shift();
		}
		lastKey = key ?? '';
		lastAt = now;
		future = [];
		content = { ...content, annots: next };
		autosave.schedule();
	}
	function undo() {
		const prev = past.pop();
		if (!prev || !content) return;
		future.push(content.annots);
		content = { ...content, annots: prev };
		lastKey = '';
		autosave.schedule();
	}
	function redo() {
		const next = future.pop();
		if (!next || !content) return;
		past.push(content.annots);
		content = { ...content, annots: next };
		autosave.schedule();
	}

	const autosave = createAutosave(async () => {
		if (!content || readonly || !doc) return;
		// Form values: everything pdf.js keeps for the form widgets.
		const fields = formValues(doc);
		content = { ...content, fields };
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
		const bytes = new Uint8Array(await blob.arrayBuffer());
		let password: string | undefined;
		for (;;) {
			try {
				const d = await openPdf(bytes, password);
				for (const [k, v] of Object.entries(c.fields)) d.annotationStorage.setValue(k, v);
				doc = d;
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
	});

	async function rename(title: string) {
		meta = (await renameFile(id, title)) ?? meta;
	}

	// ---------- Tools ----------

	async function addNote(page: number, at: Pt) {
		tool = 'select';
		const text = await promptDialog(t().pdf.noteText, '');
		if (!text?.trim() || !content) return;
		const size = 11;
		const w = 180;
		const lines = wrap(text, w - 8, (s) => s.length * size * 0.5).length;
		const h = Math.max(24, lines * size * 1.25 + 8);
		const a: PdfAnnot = { id: crypto.randomUUID(), page, kind: 'note', color: '#e8b600', x1: at.x, y1: at.y - h, x2: at.x + w, y2: at.y, text, size };
		commit([...content.annots, a]);
		selected = a.id;
	}

	async function editNote(a: Extract<PdfAnnot, { kind: 'note' }>) {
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

	function key(e: KeyboardEvent) {
		const t2 = e.target as HTMLElement;
		if (t2.closest('input, textarea, select, [contenteditable="true"]')) return;
		const mod = e.ctrlKey || e.metaKey;
		if (mod && e.key.toLowerCase() === 'z' && !e.shiftKey) {
			e.preventDefault();
			undo();
		} else if (mod && (e.key.toLowerCase() === 'y' || (e.key.toLowerCase() === 'z' && e.shiftKey))) {
			e.preventDefault();
			redo();
		} else if (mod && e.key.toLowerCase() === 'f') {
			e.preventDefault();
			findOpen = true;
		} else if ((e.key === 'Delete' || e.key === 'Backspace') && selected && !readonly) {
			e.preventDefault();
			removeSelected();
		} else if (e.key === 'Escape') {
			if (placing) placing = null;
			tool = 'select';
			selected = null;
		}
	}

	// ---------- Download ----------

	/** The original, or the PDF with the annotations and form values merged in. */
	async function pdfBytes(original: boolean): Promise<Uint8Array> {
		await autosave.flush();
		const blob = await getBlob(content!.blobId);
		if (!blob) throw new Error('PDF missing');
		if (original) return new Uint8Array(await blob.arrayBuffer());
		const [{ mergePdf }, { fillForms }, { loadBlobBytes }] = await Promise.all([import('#lib/pdf/export.ts'), import('#lib/pdf/pdfjs.ts'), import('#lib/files/office.ts')]);
		return mergePdf(content!, loadBlobBytes, fillForms);
	}

	/**
	 * Opens the PDF in a new tab with the browser's own viewer. The tab is opened right away (inside the click, so
	 * pop-up blockers allow it) and receives the blob: URL once the PDF is ready.
	 */
	async function openInTab(original: boolean) {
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
			const bytes = await pdfBytes(original);
			const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: 'application/pdf' }));
			win.location.href = url;
			// The tab keeps its own copy once loaded.
			setTimeout(() => URL.revokeObjectURL(url), 60_000);
		} catch (e) {
			win.close();
			console.error(e);
			toast.error(t().file.exportFailed, { detail: String((e as Error)?.message ?? e) });
		}
	}

	async function download(original: boolean) {
		if (!content || !meta || busy) return;
		busy = true;
		try {
			const bytes = await pdfBytes(original);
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

	const TOOLS = $derived([
		{ id: 'select' as Tool, icon: 'pointer' as const, label: t().pdf.select },
		{ id: 'highlight' as Tool, icon: 'highlighter' as const, label: t().pdf.highlight },
		{ id: 'draw' as Tool, icon: 'pen' as const, label: t().pdf.draw },
		{ id: 'note' as Tool, icon: 'note' as const, label: t().pdf.note }
	]);
</script>

<svelte:window onkeydown={key} />

{#if missing}
	<div class="grid h-dvh place-items-center p-6 text-center">
		<div>
			<p class="mb-3 text-muted">{t().file.notFound}</p>
			<a class="btn" href={withBase('/')}>{t().nav.library}</a>
		</div>
	</div>
{:else}
	<div class="flex h-dvh flex-col">
		<EditorHeader title={meta?.title ?? ''} kind="pdf" status={autosave.state.status} {readonly} onrename={rename}>
			{#snippet menus()}
				<Menu label={t().file.menuFile} align="right" disabled={!content}>
					{#snippet children(close)}
						<button class="menu-item" disabled={busy} onclick={() => (close(), download(false))}><Icon name="download" size={16} />{t().pdf.download}</button>
						<button class="menu-item" disabled={busy} onclick={() => (close(), download(true))}><Icon name="download" size={16} />{t().pdf.original}</button>
						<div class="my-1 border-t border-line"></div>
						<button class="menu-item" onclick={() => (close(), openInTab(false))}><Icon name="external" size={16} />{t().pdf.openTab}</button>
						<button class="menu-item" onclick={() => (close(), openInTab(true))}><Icon name="external" size={16} />{t().pdf.openTabOriginal}</button>
						<div class="my-1 border-t border-line"></div>
						<button class="menu-item" onclick={() => (close(), (versionsOpen = true))}><Icon name="restore" size={16} />{t().versions.title}…</button>
					{/snippet}
				</Menu>
			{/snippet}
			{#snippet actions()}
				<button class="tb" title={t().pdf.openTab} aria-label={t().pdf.openTab} disabled={!content} onclick={() => openInTab(false)}><Icon name="external" /></button>
				<button class="tb" title="{t().pdf.find} (Ctrl+F)" aria-label={t().pdf.find} aria-pressed={findOpen} onclick={() => (findOpen = !findOpen)}><Icon name="search" /></button>
			{/snippet}
		</EditorHeader>

		<div class="no-print flex flex-wrap items-center gap-1 border-b border-line bg-surface px-2 py-1">
			{#if !readonly}
				{#each TOOLS as tl (tl.id)}
					<button class="tb" title={tl.label} aria-label={tl.label} aria-pressed={tool === tl.id} onclick={() => ((tool = tl.id), (placing = null))}><Icon name={tl.icon} /></button>
				{/each}
				<button class="tb" title={t().pdf.signature} aria-label={t().pdf.signature} aria-pressed={tool === 'place'} onclick={() => (signOpen = true)}><Icon name="signature" /></button>
				<span class="tb-sep"></span>
				{#if tool === 'highlight' || tool === 'draw'}
					{#each tool === 'highlight' ? HIGHLIGHT_COLORS : INK_COLORS as c (c)}
						<button class="size-6 rounded-full border-2 {(tool === 'highlight' ? hlColor : inkColor) === c ? 'border-fg' : 'border-transparent'}" style="background:{c}" title={t().pdf.color} aria-label="{t().pdf.color} {c}" onclick={() => (tool === 'highlight' ? (hlColor = c) : (inkColor = c))}></button>
					{/each}
					{#if tool === 'draw'}
						<select class="select ml-1 !py-0.5 text-xs" aria-label={t().pdf.width} bind:value={inkWidth}>
							{#each [1, 2, 4, 6] as w (w)}<option value={w}>{w} pt</option>{/each}
						</select>
					{/if}
					<span class="tb-sep"></span>
				{/if}
				<button class="tb" title={t().doc.undo} aria-label={t().doc.undo} onclick={undo}><Icon name="undo" /></button>
				<button class="tb" title={t().doc.redo} aria-label={t().doc.redo} onclick={redo}><Icon name="redo" /></button>
				<button class="tb" title={t().pdf.deleteAnnot} aria-label={t().pdf.deleteAnnot} disabled={!selected} onclick={removeSelected}><Icon name="trash" /></button>
				<span class="tb-sep"></span>
			{/if}
			<button class="tb" title={t().pdf.zoomOut} aria-label={t().pdf.zoomOut} onclick={() => viewer?.zoom('out')}><Icon name="minus" /></button>
			<button class="tb" title={t().pdf.zoomIn} aria-label={t().pdf.zoomIn} onclick={() => viewer?.zoom('in')}><Icon name="plus" /></button>
			<button class="tb px-2 text-xs" title={t().pdf.fitWidth} onclick={() => viewer?.zoom('width')}>↔</button>
			<span class="ml-auto pr-1 text-xs text-muted tabular-nums">{pages ? t().pdf.pageOf(pageNo, pages) : ''}{content?.annots.length ? ` · ${t().pdf.annotations(content.annots.length)}` : ''}</span>
		</div>

		<div class="relative min-h-0 flex-1">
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
					{readonly}
					onchange={commit}
					onfields={() => autosave.schedule()}
					onnote={addNote}
					onplace={place}
					onpage={(n, total) => ((pageNo = n), (pages = total))}
					onmatches={(current, total) => (matches = { current, total })}
					oneditnote={editNote}
				/>
			{:else}
				<div class="grid h-full place-items-center text-muted">{t().common.loading}</div>
			{/if}
		</div>
	</div>
{/if}

{#if signOpen}<SignatureDialog oninsert={onSigned} onclose={() => (signOpen = false)} />{/if}
{#if versionsOpen && content}
	<VersionsDialog fileId={id} kind="pdf" {readonly} current={() => (content ? $state.snapshot(content) : null)} onrestore={restoreVersion} onclose={() => (versionsOpen = false)} />
{/if}
