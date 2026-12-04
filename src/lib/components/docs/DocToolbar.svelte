<script lang="ts">
	// Formatting toolbar. `ver` changes on every editor transaction, so active states recompute.
	import type { Editor } from '@tiptap/core';
	import { promptDialog } from '../../client/dialogs.svelte.ts';
	import { insertImages } from '../../docs/editor.ts';
	import { prepareImage } from '../../files/images.ts';
	import { putBlob, urlFor } from '../../storage/blobs.ts';
	import { t } from '../../i18n/index.svelte.ts';
	import ColorPicker from '../ColorPicker.svelte';
	import Icon, { type IconName } from '../Icon.svelte';
	import Menu from '../Menu.svelte';
	import SpecialChars from './SpecialChars.svelte';
	import { LINE_HEIGHTS } from '../../docs/extensions/paragraph-format.ts';
	import { BORDER_WIDTHS } from '../../docs/extensions/table-extras.ts';

	let {
		editor,
		ver,
		docId,
		zoom = $bindable(100),
		onzoom,
		oninsertchart,
		onheaderfooter
	}: { editor: Editor; ver: number; docId: string; zoom?: number; onzoom?: () => void; oninsertchart?: (kind: 'sheet' | 'new') => void; onheaderfooter?: () => void } = $props();

	/** Swatches for cell fill and table borders (Google Docs-like subset). */
	const CELL_COLORS = ['#f4cccc', '#fce5cd', '#fff2cc', '#d9ead3', '#d0e0e3', '#cfe2f3', '#d9d2e9', '#ead1dc', '#efefef', '#cccccc'];
	const BORDER_COLORS = ['#000000', '#666666', '#9a9a9a', '#cccccc', '#cc0000', '#e69138', '#6aa84f', '#3c78d8'];

	const FONTS = ['Arial', 'Calibri', 'Cambria', 'Georgia', 'Times New Roman', 'Verdana', 'Trebuchet MS', 'Courier New'];
	const SIZES = [8, 9, 10, 11, 12, 14, 16, 18, 20, 24, 28, 32, 36, 48, 72];

	const dep = <T,>(_v: number, x: T) => x;
	const a = (name: string, attrs?: Record<string, unknown>) => dep(ver, editor.isActive(name, attrs));
	const chain = () => editor.chain().focus();

	const style = $derived.by(() => {
		void ver;
		if (editor.isActive('paragraph', { docStyle: 'title' })) return 'title';
		if (editor.isActive('paragraph', { docStyle: 'subtitle' })) return 'subtitle';
		if (editor.isActive('heading', { level: 4 })) return 'h4';
		if (editor.isActive('heading', { level: 1 })) return 'h1';
		if (editor.isActive('heading', { level: 2 })) return 'h2';
		if (editor.isActive('heading', { level: 3 })) return 'h3';
		return 'p';
	});
	const ts = $derived(dep(ver, editor.getAttributes('textStyle')));
	const font = $derived((ts.fontFamily as string | undefined)?.split(',')[0].replace(/["']/g, '') ?? '');
	const size = $derived(((ts.fontSize as string | undefined) ?? '').replace('pt', ''));
	const color = $derived((ts.color as string | undefined) ?? '#000000');
	const hl = $derived(dep(ver, (editor.getAttributes('highlight').color as string | undefined) ?? 'transparent'));
	const inTable = $derived(a('table'));
	const inImage = $derived(a('image'));
	const imgAttrs = $derived(dep(ver, editor.getAttributes('image')));
	const tableAttrs = $derived(dep(ver, editor.getAttributes('table')));

	async function editAlt() {
		const alt = await promptDialog(t().object.altPrompt, (imgAttrs.alt as string | undefined) ?? '');
		if (alt !== null) chain().setImageAlt(alt).run();
	}

	function replaceImage() {
		const input = document.createElement('input');
		input.type = 'file';
		input.accept = 'image/*';
		input.onchange = async () => {
			const file = input.files?.[0];
			if (!file) return;
			const p = await prepareImage(file);
			const src = await urlFor(await putBlob(docId, p.blob));
			if (src) chain().updateAttributes('image', { src, width: null, height: null }).run();
		};
		input.click();
	}

	function setStyle(v: string) {
		if (v === 'p') chain().setParagraph().updateAttributes('paragraph', { docStyle: null }).run();
		else if (v === 'title' || v === 'subtitle') chain().setDocStyle(v).run();
		else chain().setHeading({ level: Number(v[1]) as 1 | 2 | 3 | 4 }).run();
	}

	// ---------- Paint format (Google Docs' "Paint format"): copy marks + paragraph format, apply to the next selection.
	type Painter = { marks: { type: string; attrs: Record<string, unknown> }[]; para: Record<string, unknown>; sticky: boolean };
	let painter = $state<Painter | null>(null);
	const PARA_KEYS = ['textAlign', 'lineHeight', 'spaceBefore', 'spaceAfter', 'firstLine', 'indent'];

	function pickFormat(sticky: boolean) {
		if (painter) {
			painter = null;
			return;
		}
		const from = editor.state.selection.$from;
		const marks = (editor.state.storedMarks ?? from.marks()).map((m) => ({ type: m.type.name, attrs: { ...m.attrs } }));
		const node = from.parent;
		const para = Object.fromEntries(PARA_KEYS.filter((k) => k in node.attrs).map((k) => [k, node.attrs[k]]));
		painter = { marks, para, sticky };
	}

	function applyFormat() {
		const p = painter;
		if (!p || editor.state.selection.empty) return;
		let c = editor.chain().focus().unsetAllMarks();
		for (const m of p.marks) c = c.setMark(m.type, m.attrs);
		for (const t of ['paragraph', 'heading']) c = c.updateAttributes(t, p.para);
		c.run();
		if (!p.sticky) painter = null;
	}

	$effect(() => {
		const dom = editor.view.dom as HTMLElement;
		dom.classList.toggle('painting', !!painter);
		if (!painter) return;
		const up = () => setTimeout(applyFormat, 0);
		const esc = (e: KeyboardEvent) => e.key === 'Escape' && (painter = null);
		dom.addEventListener('mouseup', up);
		addEventListener('keydown', esc);
		return () => {
			dom.removeEventListener('mouseup', up);
			removeEventListener('keydown', esc);
		};
	});

	let charsOpen = $state(false);
	const lineHeight = $derived(dep(ver, (editor.getAttributes('paragraph').lineHeight ?? editor.getAttributes('heading').lineHeight ?? null) as number | null));
	const spacing = $derived(dep(ver, { ...editor.getAttributes('paragraph'), ...editor.getAttributes('heading') } as { spaceBefore?: number | null; spaceAfter?: number | null; firstLine?: boolean }));

	async function link() {
		const prev = (editor.getAttributes('link').href as string | undefined) ?? '';
		const url = await promptDialog(t().doc.linkUrl, prev || 'https://');
		if (url === null) return;
		if (!url.trim() || url.trim() === 'https://') chain().extendMarkRange('link').unsetLink().run();
		else chain().extendMarkRange('link').setLink({ href: url.trim() }).run();
	}

	function pickImage() {
		const input = document.createElement('input');
		input.type = 'file';
		input.accept = 'image/*';
		input.multiple = true;
		input.onchange = () => void insertImages(editor, docId, [...(input.files ?? [])]);
		input.click();
	}

	let gridHover = $state({ r: 0, c: 0 });

	type Btn = { icon: IconName; label: string; run: () => void; active?: boolean; disabled?: boolean };
	const marks = $derived<Btn[]>([
		{ icon: 'bold', label: `${t().doc.bold} (Ctrl+B)`, run: () => chain().toggleBold().run(), active: a('bold') },
		{ icon: 'italic', label: `${t().doc.italic} (Ctrl+I)`, run: () => chain().toggleItalic().run(), active: a('italic') },
		{ icon: 'underline', label: `${t().doc.underline} (Ctrl+U)`, run: () => chain().toggleUnderline().run(), active: a('underline') },
		{ icon: 'strike', label: t().doc.strike, run: () => chain().toggleStrike().run(), active: a('strike') }
	]);
	const aligns = $derived<Btn[]>([
		{ icon: 'alignLeft', label: t().doc.alignLeft, run: () => chain().setTextAlign('left').run(), active: a('paragraph', { textAlign: 'left' }) || a('heading', { textAlign: 'left' }) },
		{ icon: 'alignCenter', label: t().doc.alignCenter, run: () => chain().setTextAlign('center').run(), active: a('paragraph', { textAlign: 'center' }) || a('heading', { textAlign: 'center' }) },
		{ icon: 'alignRight', label: t().doc.alignRight, run: () => chain().setTextAlign('right').run(), active: a('paragraph', { textAlign: 'right' }) || a('heading', { textAlign: 'right' }) },
		{ icon: 'justify', label: t().doc.justify, run: () => chain().setTextAlign('justify').run(), active: a('paragraph', { textAlign: 'justify' }) || a('heading', { textAlign: 'justify' }) }
	]);
	const lists = $derived<Btn[]>([
		{ icon: 'listBullet', label: t().doc.bulletList, run: () => chain().toggleBulletList().run(), active: a('bulletList') },
		{ icon: 'listOrdered', label: t().doc.orderedList, run: () => chain().toggleOrderedList().run(), active: a('orderedList') },
		{ icon: 'listTask', label: t().doc.taskList, run: () => chain().toggleTaskList().run(), active: a('taskList') },
		{ icon: 'outdent', label: t().doc.outdent, run: () => chain().outdent().run() },
		{ icon: 'indent', label: t().doc.indent, run: () => chain().indent().run() }
	]);
</script>

{#snippet btn(b: Btn)}
	<button class="tb" title={b.label} aria-label={b.label} aria-pressed={b.active ?? undefined} disabled={b.disabled} onmousedown={(e) => e.preventDefault()} onclick={b.run}>
		<Icon name={b.icon} />
	</button>
{/snippet}

<div class="no-print flex items-center gap-0.5 overflow-x-auto border-b border-line bg-surface px-2 py-1 [scrollbar-width:thin] md:flex-wrap md:overflow-visible" role="toolbar" aria-label={t().doc.format}>
	<button class="tb" title="{t().doc.undo} (Ctrl+Z)" aria-label={t().doc.undo} disabled={dep(ver, !editor.can().undo())} onmousedown={(e) => e.preventDefault()} onclick={() => chain().undo().run()}><Icon name="undo" /></button>
	<button class="tb" title="{t().doc.redo} (Ctrl+Y)" aria-label={t().doc.redo} disabled={dep(ver, !editor.can().redo())} onmousedown={(e) => e.preventDefault()} onclick={() => chain().redo().run()}><Icon name="redo" /></button>
	<span class="tb-sep"></span>
	<select class="select w-20 shrink-0" aria-label={t().doc.zoom} title={t().doc.zoom} bind:value={zoom} onchange={() => onzoom?.()}>
		{#each [...new Set([50, 75, 90, 100, 125, 150, 200, zoom])].sort((x, y) => x - y) as z (z)}<option value={z}>{z}%</option>{/each}
	</select>
	<span class="tb-sep"></span>
	<select class="select w-36 shrink-0" aria-label={t().doc.style} title={t().doc.style} value={style} onchange={(e) => setStyle((e.currentTarget as HTMLSelectElement).value)}>
		<option value="p">{t().doc.normal}</option>
		<option value="title">{t().doc.titleStyle}</option>
		<option value="subtitle">{t().doc.subtitleStyle}</option>
		<option value="h1">{t().doc.h1}</option>
		<option value="h2">{t().doc.h2}</option>
		<option value="h3">{t().doc.h3}</option>
		<option value="h4">{t().doc.h4}</option>
	</select>
	<select
		class="select w-36 shrink-0"
		aria-label={t().doc.font}
		title={t().doc.font}
		value={font}
		onchange={(e) => {
			const v = (e.currentTarget as HTMLSelectElement).value;
			if (v) chain().setFontFamily(v).run();
			else chain().unsetFontFamily().run();
		}}
	>
		<option value="">Arial</option>
		{#each FONTS as f (f)}<option value={f} style="font-family:{f}">{f}</option>{/each}
	</select>
	<select
		class="select w-16 shrink-0"
		aria-label={t().doc.size}
		title={t().doc.size}
		value={size}
		onchange={(e) => {
			const v = (e.currentTarget as HTMLSelectElement).value;
			if (v) chain().setFontSize(`${v}pt`).run();
			else chain().unsetFontSize().run();
		}}
	>
		<option value="">11</option>
		{#each SIZES as s (s)}<option value={String(s)}>{s}</option>{/each}
	</select>
	<span class="tb-sep"></span>
	<button class="tb {painter ? 'bg-accent-soft text-accent' : ''}" title={t().doc.paintFormat} aria-label={t().doc.paintFormat} aria-pressed={!!painter} onmousedown={(e) => e.preventDefault()} onclick={() => pickFormat(false)} ondblclick={() => ((painter = null), pickFormat(true))}><Icon name="paint" /></button>
	{#each marks as b (b.icon)}{@render btn(b)}{/each}
	<button class="tb text-xs font-semibold" title="{t().doc.superscript} (Ctrl+.)" aria-label={t().doc.superscript} aria-pressed={a('superscript')} onmousedown={(e) => e.preventDefault()} onclick={() => chain().toggleSuperscript().run()}>x²</button>
	<button class="tb text-xs font-semibold" title="{t().doc.subscript} (Ctrl+,)" aria-label={t().doc.subscript} aria-pressed={a('subscript')} onmousedown={(e) => e.preventDefault()} onclick={() => chain().toggleSubscript().run()}>x₂</button>
	<Menu title={t().doc.color} triggerClass="tb gap-0">
		{#snippet icon()}<span class="flex flex-col items-center"><Icon name="color" size={16} /><span class="-mt-0.5 h-1 w-4 rounded-sm" style="background:{color}"></span></span>{/snippet}
		{#snippet children(close)}
			<ColorPicker {close} onpick={(c) => (c ? chain().setColor(c).run() : chain().unsetColor().run())} />
		{/snippet}
	</Menu>
	<Menu title={t().doc.highlight} triggerClass="tb gap-0">
		{#snippet icon()}<span class="flex flex-col items-center"><Icon name="highlight" size={16} /><span class="-mt-0.5 h-1 w-4 rounded-sm border border-line" style="background:{hl}"></span></span>{/snippet}
		{#snippet children(close)}
			<ColorPicker {close} onpick={(c) => (c ? chain().setHighlight({ color: c }).run() : chain().unsetHighlight().run())} />
		{/snippet}
	</Menu>
	<span class="tb-sep"></span>
	{#each aligns as b (b.icon)}{@render btn(b)}{/each}
	<span class="tb-sep"></span>
	<Menu title={t().doc.lineSpacing} triggerClass="tb gap-0">
		{#snippet icon()}<Icon name="lineSpacing" />{/snippet}
		{#snippet children(close)}
			{#each LINE_HEIGHTS as lh (lh)}
				<button class="menu-item" aria-pressed={lineHeight === lh} onclick={() => (close(), chain().setLineHeight(lh).run())}><span class="w-4">{#if lineHeight === lh || (!lineHeight && lh === 1.15)}<Icon name="check" size={14} />{/if}</span>{t().doc.lineHeightOf(lh)}</button>
			{/each}
			<div class="my-1 border-t border-line"></div>
			<button class="menu-item" onclick={() => (close(), chain().setParagraphSpacing({ before: spacing.spaceBefore ? null : 12 }).run())}>{spacing.spaceBefore ? t().doc.removeSpaceBefore : t().doc.addSpaceBefore}</button>
			<button class="menu-item" onclick={() => (close(), chain().setParagraphSpacing({ after: spacing.spaceAfter ? null : 12 }).run())}>{spacing.spaceAfter ? t().doc.removeSpaceAfter : t().doc.addSpaceAfter}</button>
			<div class="my-1 border-t border-line"></div>
			<button class="menu-item" aria-pressed={!!spacing.firstLine} onclick={() => (close(), chain().toggleFirstLine().run())}><span class="w-4">{#if spacing.firstLine}<Icon name="check" size={14} />{/if}</span>{t().doc.firstLine}</button>
		{/snippet}
	</Menu>
	{#each lists as b (b.icon)}{@render btn(b)}{/each}
	<span class="tb-sep"></span>
	{@render btn({ icon: 'link', label: t().doc.link, run: link, active: a('link') })}
	{@render btn({ icon: 'image', label: t().doc.image, run: pickImage })}
	<Menu title={t().doc.table} triggerClass="tb gap-0 {inTable ? 'text-accent' : ''}">
		{#snippet icon()}<Icon name="table" />{/snippet}
		{#snippet children(close)}
			<div class="px-3 pt-1 pb-2">
				<p class="mb-1 text-xs text-muted">{t().doc.insertTable} {gridHover.r ? `${gridHover.r}×${gridHover.c}` : ''}</p>
				<div class="grid grid-cols-8 gap-0.5" role="grid" tabindex="-1" onmouseleave={() => (gridHover = { r: 0, c: 0 })}>
					{#each Array(64) as _, i (i)}
						{@const r = Math.floor(i / 8) + 1}
						{@const c = (i % 8) + 1}
						<button
							class="size-4 rounded-[2px] border {r <= gridHover.r && c <= gridHover.c ? 'border-accent bg-accent-soft' : 'border-line'}"
							aria-label="{r}×{c}"
							onmouseenter={() => (gridHover = { r, c })}
							onfocus={() => (gridHover = { r, c })}
							onclick={() => {
								close();
								chain().insertTable({ rows: r, cols: c, withHeaderRow: false }).run();
							}}
						></button>
					{/each}
				</div>
			</div>
			{#if inTable}
				<div class="my-1 border-t border-line"></div>
				<button class="menu-item" onclick={() => (close(), chain().addRowBefore().run())}>{t().doc.addRowBefore}</button>
				<button class="menu-item" onclick={() => (close(), chain().addRowAfter().run())}>{t().doc.addRowAfter}</button>
	{#if inImage}
		<span class="tb-sep"></span>
		<span class="px-1 text-xs text-faint">{t().object.image}</span>
		{@render btn({ icon: 'alignLeft', label: t().docImage.alignLeft, run: () => chain().setImageAlign('left').run(), active: !imgAttrs.wrap && (!imgAttrs.align || imgAttrs.align === 'left') })}
		{@render btn({ icon: 'alignCenter', label: t().docImage.alignCenter, run: () => chain().setImageAlign('center').run(), active: imgAttrs.align === 'center' })}
		{@render btn({ icon: 'alignRight', label: t().docImage.alignRight, run: () => chain().setImageAlign('right').run(), active: imgAttrs.align === 'right' })}
		{@render btn({ icon: 'wrapLeft', label: t().docImage.wrapLeft, run: () => chain().setImageWrap(imgAttrs.wrap === 'left' ? 'inline' : 'left').run(), active: imgAttrs.wrap === 'left' })}
		{@render btn({ icon: 'wrapRight', label: t().docImage.wrapRight, run: () => chain().setImageWrap(imgAttrs.wrap === 'right' ? 'inline' : 'right').run(), active: imgAttrs.wrap === 'right' })}
		{@render btn({ icon: 'caption', label: t().docImage.caption, run: () => chain().addImageCaption(t().docImage.captionPlaceholder).run() })}
		<button class="tb px-2 text-xs font-medium" title={t().object.alt} aria-label={t().object.alt} onmousedown={(e) => e.preventDefault()} onclick={editAlt}>ALT</button>
		{@render btn({ icon: 'restore', label: t().docImage.replace, run: replaceImage })}
	{/if}
				<button class="menu-item" onclick={() => (close(), chain().deleteRow().run())}>{t().doc.deleteRow}</button>
				<button class="menu-item" onclick={() => (close(), chain().addColumnBefore().run())}>{t().doc.addColBefore}</button>
				<button class="menu-item" onclick={() => (close(), chain().addColumnAfter().run())}>{t().doc.addColAfter}</button>
				<button class="menu-item" onclick={() => (close(), chain().deleteColumn().run())}>{t().doc.deleteCol}</button>
				<button class="menu-item" disabled={!editor.can().mergeCells()} onclick={() => (close(), chain().mergeCells().run())}>{t().doc.mergeCells}</button>
				<button class="menu-item" disabled={!editor.can().splitCell()} onclick={() => (close(), chain().splitCell().run())}>{t().doc.splitCell}</button>
				<button class="menu-item" onclick={() => (close(), chain().toggleHeaderRow().run())}>{t().doc.toggleHeader}</button>
				<button class="menu-item" onclick={() => (close(), chain().distributeColumns().run())}>{t().doc.distributeCols}</button>
				<div class="my-1 border-t border-line"></div>
				<p class="px-3 pt-1 pb-1 text-xs text-muted">{t().doc.cellColor}</p>
				<div class="flex flex-wrap gap-1 px-3 pb-2">
					<button class="size-5 rounded-sm border border-line bg-[linear-gradient(135deg,transparent_45%,#d33_45%,#d33_55%,transparent_55%)]" title={t().doc.noColor} aria-label="{t().doc.cellColor}: {t().doc.noColor}" onclick={() => (close(), chain().setCellBackground(null).run())}></button>
					{#each CELL_COLORS as c (c)}<button class="size-5 rounded-sm border border-black/10 hover:scale-110" style="background:{c}" title={c} aria-label="{t().doc.cellColor}: {c}" onclick={() => (close(), chain().setCellBackground(c).run())}></button>{/each}
				</div>
				<p class="px-3 pt-1 pb-1 text-xs text-muted">{t().doc.borders}</p>
				<div class="flex flex-wrap gap-1 px-3 pb-1.5">
					<button class="rounded border px-1.5 py-0.5 text-xs {tableAttrs.borderWidth === 0 ? 'border-accent bg-accent-soft text-accent' : 'border-line'}" onclick={() => (close(), chain().setTableBorders({ width: 0 }).run())}>{t().doc.borderNone}</button>
					{#each BORDER_WIDTHS as w (w)}<button class="rounded border px-1.5 py-0.5 text-xs {tableAttrs.borderWidth === w ? 'border-accent bg-accent-soft text-accent' : 'border-line'}" onclick={() => (close(), chain().setTableBorders({ width: w }).run())}>{t().doc.borderWidth(w)}</button>{/each}
				</div>
				<div class="flex flex-wrap items-center gap-1 px-3 pb-2">
					<span class="mr-1 text-xs text-faint">{t().doc.borderColor}</span>
					{#each BORDER_COLORS as c (c)}<button class="size-5 rounded-sm border-2 hover:scale-110 {tableAttrs.borderColor === c ? 'border-accent' : 'border-black/10'}" style="background:{c}" title={c} aria-label="{t().doc.borderColor}: {c}" onclick={() => (close(), chain().setTableBorders({ color: c, ...(tableAttrs.borderWidth === 0 ? { width: null } : {}) }).run())}></button>{/each}
				</div>
				<div class="my-1 border-t border-line"></div>
				<button class="menu-item text-bad" onclick={() => (close(), chain().deleteTable().run())}>{t().doc.deleteTable}</button>
			{/if}
		{/snippet}
	</Menu>
	<Menu title={t().doc.insert} triggerClass="tb gap-0">
		{#snippet icon()}<Icon name="plus" />{/snippet}
		{#snippet children(close)}
			<button class="menu-item" onclick={() => (close(), chain().toggleBlockquote().run())}><Icon name="quote" size={16} />{t().doc.quote}</button>
			<button class="menu-item" onclick={() => (close(), chain().toggleCode().run())}><Icon name="code" size={16} />{t().doc.code}</button>
			<button class="menu-item" onclick={() => (close(), chain().toggleCodeBlock().run())}><Icon name="code" size={16} />{t().doc.codeBlock}</button>
			<button class="menu-item" onclick={() => (close(), chain().setHorizontalRule().run())}><Icon name="hr" size={16} />{t().doc.hr}</button>
			<button class="menu-item" onclick={() => (close(), (charsOpen = true))}><span class="w-4 text-center">Ω</span>{t().doc.specialChars}…</button>
			<div class="my-1 border-t border-line"></div>
			<button class="menu-item" onclick={() => (close(), chain().insertTableOfContents().run())}><Icon name="toc" size={16} />{t().doc.toc}</button>
			<button class="menu-item" onclick={() => (close(), chain().insertFootnote().run())}><Icon name="footnote" size={16} />{t().doc.footnote}<span class="ml-auto pl-3 text-xs text-faint">Ctrl+Alt+F</span></button>
			<button class="menu-item" onclick={() => (close(), onheaderfooter?.())}><Icon name="headerFooter" size={16} />{t().doc.headerFooter}…</button>
			<div class="my-1 border-t border-line"></div>
			<button class="menu-item" onclick={() => (close(), oninsertchart?.('sheet'))}><Icon name="chart" size={16} />{t().chart.fromSheet}</button>
			<button class="menu-item" onclick={() => (close(), oninsertchart?.('new'))}><Icon name="chart" size={16} />{t().chart.newData}</button>
		{/snippet}
	</Menu>
	{@render btn({ icon: 'clear', label: t().doc.clearFormat, run: () => chain().unsetAllMarks().clearNodes().run() })}
</div>

{#if charsOpen}
	<SpecialChars oninsert={(ch) => chain().insertContent(ch).run()} onclose={() => ((charsOpen = false), editor.commands.focus())} />
{/if}
