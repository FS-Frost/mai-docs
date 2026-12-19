<script lang="ts">
	import { onMount, onDestroy, tick } from 'svelte';
	import PrintDialog from '#lib/components/sheets/PrintDialog.svelte';
	import SheetPrint from '#lib/components/sheets/SheetPrint.svelte';
	import { MARGIN_MM, PAPER_MM, type PrintOptions } from '#lib/sheets/print.ts';
	import type { Range as CellRange } from '#lib/sheets/addr.ts';
	import type { Sheet as SheetModel } from '#lib/sheets/model.ts';
	import { page as kitPage } from '$app/state';
	import EditorHeader from '#lib/components/EditorHeader.svelte';
	import VersionsDialog from '#lib/components/VersionsDialog.svelte';
	import { autoVersion } from '#lib/storage/versions.ts';
	import Grid from '#lib/components/sheets/Grid.svelte';
	import FormulaBar from '#lib/components/sheets/FormulaBar.svelte';
	import SheetToolbar from '#lib/components/sheets/SheetToolbar.svelte';
	import SheetTabs from '#lib/components/sheets/SheetTabs.svelte';
	import FilterMenu from '#lib/components/sheets/FilterMenu.svelte';
	import SheetFindBar from '#lib/components/sheets/SheetFindBar.svelte';
	import CleanupDialog from '#lib/components/sheets/CleanupDialog.svelte';
	import ValidationPanel from '#lib/components/sheets/ValidationPanel.svelte';
	import CondFormatPanel from '#lib/components/sheets/CondFormatPanel.svelte';
	import AiPanel from '#lib/components/ai/AiPanel.svelte';
	import HelpPanel from '#lib/components/HelpPanel.svelte';
	import { isHelpKey } from '#lib/help/content.ts';
	import { sheetAdapter } from '#lib/ai/sheet-adapter.ts';
	import { rangeA1 } from '#lib/sheets/addr.ts';
	import ChartPanel from '#lib/components/charts/ChartPanel.svelte';
	import { chartData, resolveRange } from '#lib/sheets/charts.ts';
	import Icon from '#lib/components/Icon.svelte';
	import Menu from '#lib/components/Menu.svelte';
	import ContextMenu from '#lib/components/ContextMenu.svelte';
	import { Book, type PasteMode } from '#lib/sheets/book.svelte.ts';
	import { SheetView } from '#lib/sheets/view.svelte.ts';
	import * as A from '#lib/sheets/actions.ts';
	import { sheetToCSV } from '#lib/sheets/io/csv.ts';
	import { writeXlsx, type LoadImage } from '#lib/sheets/io/xlsx.ts';
	import { loadOfficeImage } from '#lib/files/office.ts';
	import type { CellImage, WorkbookContent } from '#lib/sheets/model.ts';
	import { promptDialog } from '#lib/client/dialogs.svelte.ts';
	import { t } from '#lib/i18n/index.svelte.ts';
	import { createAutosave } from '#lib/storage/autosave.svelte.ts';
	import { pruneBlobs } from '#lib/storage/blobs.ts';
	import { getHandle, setHandle } from '#lib/storage/handles.ts';
	import { acquireFileLock, type FileLock } from '#lib/storage/locks.ts';
	import { getContent, getMeta, renameFile, saveContent, type FileMeta } from '#lib/storage/library.ts';
	import { fileName, saveAs, writeHandle } from '#lib/files/save.ts';
	import { toast } from '#lib/client/toast.svelte.ts';
	import { withBase } from '#lib/client/base.ts';

	const id = $derived(kitPage.params.id ?? '');

	let meta = $state<FileMeta | null>(null);
	let missing = $state(false);
	let view = $state.raw<SheetView | null>(null);
	let lock: FileLock | null = null;
	let readonly = $state(false);
	let handleName = $state<string | null>(null);
	let ctxMenu = $state<{ x: number; y: number; kind: 'cell' | 'row' | 'col' } | null>(null);
	let filterMenu = $state<{ col: number; x: number; y: number } | null>(null);

	const editing = $derived.by(() => {
		if (!view?.editingChart) return null;
		void view.book.rev;
		const o = view.book.object(view.sheet.id, view.editingChart);
		return o?.kind === 'chart' ? { ...o } : null;
	});

	const loadImage: LoadImage = loadOfficeImage;
	const xlsxBytes = (v: SheetView) => writeXlsx(v.book.wb, loadImage, (s, r, c) => v.book.text(s, r, c), (s, r, c) => v.book.autoFmt(s, r, c));

	const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

	let versionsOpen = $state(false);

	/** Restores a version: stop autosave (so the current state is not written back), store the version, reload. */
	async function restoreVersion(content: unknown) {
		await autosave.flush();
		autosave.destroy();
		await saveContent(id, content);
		location.reload();
	}

	const autosave = createAutosave(async () => {
		if (!view || readonly) return;
		const c = view.book.content();
		meta = await saveContent(id, c);
		void autoVersion(id, c);
	});

	onMount(async () => {
		const m = await getMeta(id);
		const content = await getContent<WorkbookContent>(id);
		if (!m || !content || m.kind !== 'sheet') {
			missing = true;
			return;
		}
		meta = m;
		lock = await acquireFileLock(id);
		// Version history: snapshot of the file as it was opened (when it changed since the last version).
		if (!lock.readonly) void autoVersion(id, content);
		readonly = lock.readonly;
		handleName = (await getHandle(id))?.name ?? null;
		const book = new Book(content);
		book.engine.recalcVolatile();
		book.onChange = () => autosave.schedule();
		view = new SheetView(book, id);
		view.focusTick++;
	});

	onDestroy(() => {
		autosave.destroy();
		const v = view;
		if (v && !readonly) void autosave.flush().then(() => pruneBlobs(id, v.book.content()));
		lock?.release();
	});

	async function rename(title: string) {
		meta = (await renameFile(id, title)) ?? meta;
	}

	async function exportAs(kind: 'xlsx' | 'csv') {
		if (!view || !meta) return;
		view.commit();
		try {
			const blob =
				kind === 'xlsx'
					? new Blob([(await xlsxBytes(view)) as BlobPart], { type: XLSX_MIME })
					: new Blob(['﻿' + sheetToCSV(view.book.active)], { type: 'text/csv;charset=utf-8' });
			const ext = kind === 'xlsx' ? '.xlsx' : '.csv';
			const name = kind === 'csv' && view.book.wb.sheets.length > 1 ? `${meta.title} - ${view.book.active.name}` : meta.title;
			const res = await saveAs(blob, { name: fileName(name, ext), mime: kind === 'xlsx' ? XLSX_MIME : 'text/csv', ext, description: ext });
			if (res && res !== 'downloaded') {
				if (kind === 'xlsx') {
					await setHandle(id, res);
					handleName = res.name;
				}
				toast.success(t().file.savedToDisk(res.name));
			} else if (res === 'downloaded') toast.success(t().file.downloaded(fileName(name, ext)));
		} catch (e) {
			console.error(e);
			toast.error(t().file.exportFailed, { detail: String((e as Error)?.message ?? e) });
		}
		view.focusTick++;
	}

	async function save() {
		if (!view) return;
		view.commit();
		await autosave.flush();
		const h = await getHandle(id);
		if (h) {
			try {
				await writeHandle(h, new Blob([(await xlsxBytes(view)) as BlobPart], { type: XLSX_MIME }));
				toast.success(t().file.savedToDisk(h.name), { key: 'save' });
				view.focusTick++;
				return;
			} catch {
				/* fall back to Save As */
			}
		}
		await exportAs('xlsx');
	}

	let cleanup = $state<'dedupe' | 'split' | null>(null);
	let validationOpen = $state(false);
	let aiOpen = $state(false);
	// Help panel (one right panel at a time: it closes the assistant and the other way round).
	let helpOpen = $state(false);
	function toggleHelp() {
		helpOpen = !helpOpen;
		if (helpOpen) aiOpen = false;
		else if (view) view.focusTick++;
	}
	const sheetAi = sheetAdapter({
		view: () => view,
		actions: {
			export_xlsx: () => void exportAs('xlsx'),
			export_csv: () => void exportAs('csv'),
			print: () => (printOpen = true),
			find_replace: () => ((findOpen = true), (replaceOpen = true)),
			version_history: () => (versionsOpen = true),
			conditional_format_panel: () => ((cfOpen = true), (validationOpen = false)),
			validation_panel: () => ((validationOpen = true), (cfOpen = false))
		}
	});
	let cfOpen = $state(false);
	let printOpen = $state(false);
	let printJob = $state.raw<{ options: PrintOptions; targets: { sheet: SheetModel; range?: CellRange }[] } | null>(null);

	/** Renders the print tables, sets @page (paper, orientation, margins) and opens the browser's print dialog. */
	/** Real PDF (selectable text) with the print dialog's options. */
	async function downloadPdf(o: PrintOptions) {
		printOpen = false;
		const v = view;
		if (!v || !meta) return;
		v.commit();
		const targets = o.scope === 'workbook' ? v.book.wb.sheets.map((sheet) => ({ sheet })) : o.scope === 'selection' ? [{ sheet: v.sheet, range: v.book.clampRanges(v.sheet, [v.primary])[0] }] : [{ sheet: v.sheet }];
		try {
			const { sheetsToPdf } = await import('#lib/pdf/write-sheet.ts');
			const { bytes, replaced } = await sheetsToPdf(targets, o, (s, r, c) => v.book.display(s, r, c), meta.title);
			const name = fileName(meta.title, '.pdf');
			const res = await saveAs(new Blob([bytes as BlobPart], { type: 'application/pdf' }), { name, mime: 'application/pdf', ext: '.pdf', description: 'PDF' });
			if (res) toast.success(res === 'downloaded' ? t().file.downloaded(name) : t().file.savedToDisk(res.name));
			if (replaced) toast.warn(t().file.pdfReplaced);
		} catch (e) {
			console.error(e);
			toast.error(t().file.exportFailed, { detail: String((e as Error)?.message ?? e) });
		}
	}

	async function print(o: PrintOptions) {
		printOpen = false;
		const v = view;
		if (!v) return;
		v.commit();
		const g = v.primary;
		const targets = o.scope === 'workbook' ? v.book.wb.sheets.map((sheet) => ({ sheet })) : o.scope === 'selection' ? [{ sheet: v.sheet, range: v.book.clampRanges(v.sheet, [g])[0] }] : [{ sheet: v.sheet }];
		const [w, h] = PAPER_MM[o.paper];
		const m = MARGIN_MM[o.margins];
		let style = document.getElementById('mai-print-page') as HTMLStyleElement | null;
		if (!style) {
			style = document.createElement('style');
			style.id = 'mai-print-page';
			document.head.append(style);
		}
		style.textContent = `@page { size: ${o.landscape ? h : w}mm ${o.landscape ? w : h}mm; margin: ${m}mm; }`;
		printJob = { options: o, targets };
		await tick();
		window.print();
		printJob = null;
		v.focusTick++;
	}
	let findOpen = $state(false);
	let replaceOpen = $state(false);
	let findBar = $state<ReturnType<typeof SheetFindBar>>();

	function onKey(e: KeyboardEvent) {
		const mod = (e.ctrlKey || e.metaKey) && !e.altKey;
		const k = e.key.toLowerCase();
		if (mod && k === 'p' && view) {
			// Ctrl+P: our print dialog (scope, paper, fit…) instead of printing the editor UI.
			e.preventDefault();
			printOpen = true;
		} else if (mod && k === 's') {
			e.preventDefault();
			void save();
		} else if (mod && (k === 'f' || k === 'h') && view) {
			// Find (Ctrl+F) / find and replace (Ctrl+H) instead of the browser's own.
			e.preventDefault();
			if (view.edit) view.commit();
			replaceOpen = k === 'h' && !readonly ? true : findOpen ? replaceOpen : false;
			findOpen = true;
			findBar?.focus();
		}
	}

	async function clipboardAction(kind: 'cut' | 'copy' | 'paste' | PasteMode | 'transpose') {
		if (!view) return;
		ctxMenu = null;
		try {
			if (kind !== 'cut' && kind !== 'copy') {
				let text: string | undefined;
				let html: string | undefined;
				try {
					const items = await navigator.clipboard.read();
					for (const it of items) {
						if (it.types.includes('text/html')) html = await (await it.getType('text/html')).text();
						if (it.types.includes('text/plain')) text = await (await it.getType('text/plain')).text();
					}
				} catch {
					text = await navigator.clipboard.readText();
				}
				view.paste({ text, html }, kind === 'paste' || kind === 'transpose' ? 'all' : kind, kind === 'transpose');
			} else {
				const { text, html } = view.copy(kind === 'cut');
				try {
					await navigator.clipboard.write([new ClipboardItem({ 'text/plain': new Blob([text], { type: 'text/plain' }), 'text/html': new Blob([html], { type: 'text/html' }) })]);
				} catch {
					await navigator.clipboard.writeText(text);
				}
			}
		} catch {
			/* clipboard permission denied: keyboard shortcuts still work */
		}
		view.focusTick++;
	}

	const cellImg = (v: SheetView) => v.book.cell(v.sheet, v.active.r, v.active.c)?.img;
	function setCellImg(v: SheetView, img: CellImage | undefined) {
		const { r, c } = v.active;
		const prev = v.book.cell(v.sheet, r, c);
		v.book.setCells(v.sheet.id, [[r * 16384 + c, { ...prev, img }]]);
	}

	/** User-hidden rows/columns inside the selected span (selecting B:D shows a hidden C). */
	function hiddenBetween(v: SheetView, axis: 'row' | 'col', sel: number[]) {
		const set = axis === 'row' ? v.sheet.hiddenRows : v.sheet.hiddenCols;
		if (!sel.length || !set.size) return [];
		const lo = Math.min(...sel);
		const hi = Math.max(...sel);
		return [...set].filter((i) => i >= lo && i <= hi);
	}

	function hideShow(v: SheetView, axis: 'row' | 'col', indices: number[], hide: boolean) {
		const list = [...indices];
		act(() => v.book.setHidden(v.sheet.id, axis, list, hide));
	}

	function act(fn: () => void) {
		ctxMenu = null;
		fn();
		if (view) view.focusTick++;
	}
</script>

<svelte:window onkeydown={onKey} onkeydowncapture={(e) => isHelpKey(e) && (e.preventDefault(), e.stopPropagation(), toggleHelp())} />
<svelte:head><title>{meta?.title ?? t().kind.sheet} — {t().app.name}</title></svelte:head>

{#if missing}
	<div class="grid h-dvh place-items-center p-6 text-center">
		<div>
			<p class="mb-4 text-muted">{t().file.notFound}</p>
			<a class="btn btn-primary" href={withBase('/')}>{t().file.backToLibrary}</a>
		</div>
	</div>
{:else}
	<div class="no-print flex h-dvh flex-col">
		<EditorHeader title={meta?.title ?? ''} kind="sheet" status={autosave.state.status} {readonly} onrename={rename}>
			{#snippet menus()}
				<Menu label={t().file.menuFile} align="right" disabled={!view}>
					{#snippet children(close)}
						<button class="menu-item" onclick={() => (close(), save())}><Icon name="save" size={16} />{t().file.saveToDisk}{#if handleName}<span class="ml-auto pl-3 text-xs text-faint">{handleName}</span>{/if}</button>
						<button class="menu-item" onclick={() => (close(), (versionsOpen = true))}><Icon name="restore" size={16} />{t().versions.title}…</button>
						<div class="my-1 border-t border-line"></div>
						<p class="px-3 pt-1 pb-0.5 text-xs text-faint">{t().doc.exportAs}</p>
						<button class="menu-item" onclick={() => (close(), exportAs('xlsx'))}><Icon name="download" size={16} />{t().sheet.fmtXlsx}</button>
						<button class="menu-item" onclick={() => (close(), exportAs('csv'))}><Icon name="download" size={16} />{t().sheet.fmtCsv}</button>
						<div class="my-1 border-t border-line"></div>
						<button class="menu-item" onclick={() => (close(), (printOpen = true))}><Icon name="print" size={16} />{t().print.menu}<span class="ml-auto pl-3 text-xs text-faint">Ctrl+P</span></button>
					{/snippet}
				</Menu>
			{/snippet}
			{#snippet actions()}
				{#if !readonly}<button class="tb" title={t().ai.open} aria-label={t().ai.open} aria-pressed={aiOpen} disabled={!view} onclick={() => ((aiOpen = !aiOpen), (helpOpen = false))}><Icon name="sparkles" /></button>{/if}
				<button class="tb" title="{t().help.open} (Ctrl+/)" aria-label={t().help.open} aria-pressed={helpOpen} onclick={toggleHelp}><Icon name="help" /></button>
			{/snippet}
		</EditorHeader>
		{#if view}
			{#if !readonly}<SheetToolbar {view} oncleanup={(k) => (cleanup = k)} onvalidation={() => ((validationOpen = true), (cfOpen = false), view && (view.editingChart = null))} oncondformat={() => ((cfOpen = true), (validationOpen = false), view && (view.editingChart = null))} />{/if}
			{#if readonly}
				<div class="no-print border-b border-warn/40 bg-warn/10 px-4 py-1.5 text-sm text-warn">{t().file.readOnlyDetail}</div>
			{/if}
			<FormulaBar {view} {readonly} />
			<div class="flex min-h-0 flex-1">
				<div class="relative flex min-w-0 flex-1 flex-col">
					{#if findOpen}
						<SheetFindBar bind:this={findBar} {view} {readonly} bind:replace={replaceOpen} onclose={() => ((findOpen = false), view && view.focusTick++)} />
					{/if}
					<Grid
						{view}
						{readonly}
						oncontext={(e, kind) => (ctxMenu = { x: e.clientX, y: e.clientY, kind })}
						onfilter={(col, x, y) => (filterMenu = { col, x, y })}
						onshortcut={(e) => (view ? A.shortcut(view, e, readonly) : false)}
					/>
				</div>
				{#if aiOpen && view && meta && !readonly}
					<AiPanel fileId={id} title={meta.title} adapter={sheetAi} tick={`${view.sheet.id}|${rangeA1(view.primary)}|${view.book.rev}`} onclose={() => ((aiOpen = false), view && view.focusTick++)} />
				{/if}
				{#if helpOpen}<HelpPanel section="sheets" onclose={() => ((helpOpen = false), view && view.focusTick++)} />{/if}
				{#if cfOpen && view && !editing}
					<CondFormatPanel {view} onclose={() => ((cfOpen = false), view && view.focusTick++)} />
				{/if}
				{#if validationOpen && view && !editing}
					<ValidationPanel {view} onclose={() => ((validationOpen = false), view && view.focusTick++)} />
				{/if}
				{#if editing && view}
					{@const v = view}
					{@const ch = editing}
					<ChartPanel
						options={ch}
						source={ch.source}
						seriesNames={chartData(v.book.wb, ch, (s, r, c) => v.book.text(s, r, c)).series.map((s) => s.name)}
						validateRange={(r) => !!resolveRange(v.book.wb, r)}
						onchange={(patch) => v.book.updateObject(v.sheet.id, ch.id, patch)}
						onclose={() => ((v.editingChart = null), v.focusTick++)}
						ondelete={() => {
							v.book.removeObject(v.sheet.id, ch.id);
							v.editingChart = null;
							v.object = null;
							v.focusTick++;
						}}
					/>
				{/if}
			</div>
			<SheetTabs {view} {readonly} />
		{:else}
			<div class="grid flex-1 place-items-center text-muted">{t().common.loading}</div>
		{/if}
	</div>
{/if}

<ContextMenu at={view ? ctxMenu : null} onclose={() => (ctxMenu = null)}>
	{#snippet children()}
	{#if view && ctxMenu}
	{@const v = view}
	<div data-ctx-menu class="contents">
		<button class="menu-item" disabled={readonly} onclick={() => clipboardAction('cut')}>{t().sheet.cut}<span class="ml-auto text-xs text-faint">Ctrl+X</span></button>
		<button class="menu-item" onclick={() => clipboardAction('copy')}>{t().sheet.copy}<span class="ml-auto text-xs text-faint">Ctrl+C</span></button>
		<button class="menu-item" disabled={readonly} onclick={() => clipboardAction('paste')}>{t().sheet.paste}<span class="ml-auto text-xs text-faint">Ctrl+V</span></button>
		<div class="px-3 pt-1 pb-0.5 text-xs text-faint">{t().sheet.pasteSpecial}</div>
		<button class="menu-item !pl-6" disabled={readonly} onclick={() => clipboardAction('values')}>{t().sheet.pasteValues}<span class="ml-auto text-xs text-faint">Ctrl+Shift+V</span></button>
		<button class="menu-item !pl-6" disabled={readonly} onclick={() => clipboardAction('formats')}>{t().sheet.pasteFormats}</button>
		<button class="menu-item !pl-6" disabled={readonly} onclick={() => clipboardAction('formulas')}>{t().sheet.pasteFormulas}</button>
		<button class="menu-item !pl-6" disabled={readonly} onclick={() => clipboardAction('transpose')}>{t().sheet.pasteTranspose}</button>
		{#if !readonly}
			<div class="my-1 border-t border-line"></div>
			{#if ctxMenu?.kind !== 'col'}
				<button class="menu-item" onclick={() => act(() => A.insert(v, 'row', false))}><Icon name="rowAdd" size={16} />{t().sheet.insertRowAbove}</button>
				<button class="menu-item" onclick={() => act(() => A.insert(v, 'row', true))}><Icon name="rowAdd" size={16} />{t().sheet.insertRowBelow}</button>
			{/if}
			{#if ctxMenu?.kind !== 'row'}
				<button class="menu-item" onclick={() => act(() => A.insert(v, 'col', false))}><Icon name="colAdd" size={16} />{t().sheet.insertColLeft}</button>
				<button class="menu-item" onclick={() => act(() => A.insert(v, 'col', true))}><Icon name="colAdd" size={16} />{t().sheet.insertColRight}</button>
			{/if}
			{#if ctxMenu?.kind !== 'col'}<button class="menu-item text-bad" onclick={() => act(() => A.remove(v, 'row'))}>{t().sheet.deleteRows}</button>{/if}
			{#if ctxMenu?.kind !== 'row'}<button class="menu-item text-bad" onclick={() => act(() => A.remove(v, 'col'))}>{t().sheet.deleteCols}</button>{/if}
			<div class="my-1 border-t border-line"></div>
			<button class="menu-item" onclick={() => act(() => v.book.clear(v.sheet.id, v.ranges, 'contents'))}>{t().sheet.clearContents}</button>
			<button class="menu-item" onclick={() => act(() => v.book.clear(v.sheet.id, v.ranges, 'formats'))}>{t().sheet.clearFormats}</button>
			<button class="menu-item" onclick={() => act(() => ((cfOpen = true), (validationOpen = false)))}>{t().cf.title}…</button>
			<button class="menu-item" onclick={() => act(() => ((validationOpen = true), (cfOpen = false)))}>{t().validation.title}…</button>
			{#if ctxMenu?.kind === 'cell' && cellImg(v)}
				{@const img = cellImg(v)!}
				<div class="my-1 border-t border-line"></div>
				<button class="menu-item" onclick={() => act(() => setCellImg(v, { ...img, fit: img.fit === 'contain' ? 'cover' : 'contain' }))}>{img.fit === 'contain' ? t().object.fitCover : t().object.fitContain}</button>
				<button class="menu-item" onclick={async () => {
					ctxMenu = null;
					const alt = await promptDialog(t().object.altPrompt, img.alt ?? '');
					if (alt !== null) setCellImg(v, { ...img, alt });
					v.focusTick++;
				}}>{t().object.alt}</button>
				<button class="menu-item text-bad" onclick={() => act(() => setCellImg(v, undefined))}>{t().object.removeImage}</button>
			{/if}
			{#if ctxMenu?.kind === 'col'}
				<button class="menu-item" onclick={() => act(() => v.book.resize(v.sheet.id, 'col', v.indices('col'), undefined))}>{t().sheet.autofit}</button>
			{/if}
			{#if ctxMenu?.kind === 'row' || ctxMenu?.kind === 'col'}
				<!-- ctxMenu becomes null while an item runs: read it defensively. -->
				{@const axis = ctxMenu?.kind === 'col' ? 'col' : 'row'}
				{@const sel = v.indices(axis)}
				{@const hiddenIn = hiddenBetween(v, axis, sel)}
				<div class="my-1 border-t border-line"></div>
				<!-- {@const} values are re-read lazily and act() clears ctxMenu: capture them before. -->
				<button class="menu-item" onclick={() => hideShow(v, axis, sel, true)}>{axis === 'row' ? t().sheet.hideRows : t().sheet.hideCols}</button>
				{#if hiddenIn.length}<button class="menu-item" onclick={() => hideShow(v, axis, hiddenIn, false)}>{axis === 'row' ? t().sheet.showRows : t().sheet.showCols}</button>{/if}
			{/if}
		{/if}
	</div>
	{/if}
	{/snippet}
</ContextMenu>

{#if printOpen && view}
	{@const g = view.primary}
	<PrintDialog hasSelection={g.r1 !== g.r2 || g.c1 !== g.c2} onprint={print} onpdf={downloadPdf} onclose={() => ((printOpen = false), view && view.focusTick++)} />
{/if}

{#if printJob && view}
	<SheetPrint book={view.book} targets={printJob.targets} options={printJob.options} />
{/if}

{#if cleanup && view}
	<CleanupDialog {view} kind={cleanup} onclose={() => ((cleanup = null), view && view.focusTick++)} />
{/if}

{#if filterMenu && view}
	<FilterMenu {view} col={filterMenu.col} x={filterMenu.x} y={filterMenu.y} onclose={() => ((filterMenu = null), view && view.focusTick++)} />
{/if}

{#if versionsOpen}
	<VersionsDialog fileId={id} kind="sheet" {readonly} current={() => view?.book.content()} onrestore={restoreVersion} onclose={() => (versionsOpen = false)} />
{/if}
