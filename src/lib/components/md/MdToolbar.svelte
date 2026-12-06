<script lang="ts">
	// Markdown editor toolbar: view mode (editor / split / preview), undo / redo and formatting commands that edit the
	// source text (md/format.ts).
	import { codeBlock, horizontalRule, insertLink, insertTable, setBlock, toggleWrap, type Block, type Edit, type Wrap } from '../../md/format.ts';
	import { t } from '../../i18n/index.svelte.ts';
	import Icon from '../Icon.svelte';
	import Menu from '../Menu.svelte';

	export type MdView = 'editor' | 'split' | 'preview';

	let {
		mode,
		readonly,
		onmode,
		onapply,
		onundo,
		onredo,
		onimage
	}: {
		mode: MdView;
		readonly: boolean;
		onmode: (m: MdView) => void;
		onapply: (make: (text: string, sel: { from: number; to: number }) => Edit) => void;
		onundo: () => void;
		onredo: () => void;
		onimage: () => void;
	} = $props();

	const m = $derived(t().md);
	const wrap = (k: Wrap) => onapply((s, sel) => toggleWrap(s, sel, k, m.sample));
	const block = (k: Block) => onapply((s, sel) => setBlock(s, sel, k));
	const views = $derived([
		{ id: 'editor' as MdView, icon: 'code' as const, label: m.viewEditor },
		{ id: 'split' as MdView, icon: 'splitView' as const, label: m.viewSplit },
		{ id: 'preview' as MdView, icon: 'eye' as const, label: m.viewPreview }
	]);
	let gridHover = $state<[number, number]>([0, 0]);
</script>

<div class="no-print flex flex-wrap items-center gap-0.5 border-b border-line bg-surface px-2 py-1" role="toolbar" aria-label={m.toolbar}>
	<div class="flex rounded-lg border border-line bg-surface-2/50 p-0.5" role="radiogroup" aria-label={m.view}>
		{#each views as v (v.id)}
			<button role="radio" aria-checked={mode === v.id} class="flex items-center gap-1 rounded-md px-2 py-0.5 text-sm {mode === v.id ? 'bg-surface font-medium text-fg shadow-sm' : 'text-muted hover:text-fg'}" title={v.label} onclick={() => onmode(v.id)}>
				<Icon name={v.icon} size={16} /><span class="hidden lg:inline">{v.label}</span>
			</button>
		{/each}
	</div>
	{#if !readonly && mode !== 'preview'}
		<span class="tb-sep"></span>
		<button class="tb" title="{t().doc.undo} (Ctrl+Z)" aria-label={t().doc.undo} onclick={onundo}><Icon name="undo" /></button>
		<button class="tb" title="{t().doc.redo} (Ctrl+Y)" aria-label={t().doc.redo} onclick={onredo}><Icon name="redo" /></button>
		<span class="tb-sep"></span>
		<Menu title={m.headingMenu} triggerClass="tb gap-0.5 !px-1.5">
			{#snippet icon()}<Icon name="heading" />{/snippet}
			{#snippet children(close)}
				<button class="menu-item" onclick={() => (close(), block('paragraph'))}>{m.paragraph}</button>
				<button class="menu-item text-xl font-bold" onclick={() => (close(), block('h1'))}>{m.h(1)}</button>
				<button class="menu-item text-lg font-bold" onclick={() => (close(), block('h2'))}>{m.h(2)}</button>
				<button class="menu-item font-bold" onclick={() => (close(), block('h3'))}>{m.h(3)}</button>
			{/snippet}
		</Menu>
		<button class="tb" title="{t().doc.bold} (Ctrl+B)" aria-label={t().doc.bold} onclick={() => wrap('bold')}><Icon name="bold" /></button>
		<button class="tb" title="{t().doc.italic} (Ctrl+I)" aria-label={t().doc.italic} onclick={() => wrap('italic')}><Icon name="italic" /></button>
		<button class="tb" title="{t().doc.strike} (Ctrl+Shift+X)" aria-label={t().doc.strike} onclick={() => wrap('strike')}><Icon name="strike" /></button>
		<button class="tb" title="{m.inlineCode} (Ctrl+E)" aria-label={m.inlineCode} onclick={() => wrap('code')}><Icon name="code" /></button>
		<span class="tb-sep"></span>
		<button class="tb" title={t().doc.bulletList} aria-label={t().doc.bulletList} onclick={() => block('bullet')}><Icon name="listBullet" /></button>
		<button class="tb" title={t().doc.orderedList} aria-label={t().doc.orderedList} onclick={() => block('ordered')}><Icon name="listOrdered" /></button>
		<button class="tb" title={t().doc.taskList} aria-label={t().doc.taskList} onclick={() => block('task')}><Icon name="listTask" /></button>
		<button class="tb" title={m.quote} aria-label={m.quote} onclick={() => block('quote')}><Icon name="quote" /></button>
		<button class="tb" title={m.codeBlock} aria-label={m.codeBlock} onclick={() => onapply(codeBlock)}><Icon name="codeBlock" /></button>
		<span class="tb-sep"></span>
		<button class="tb" title="{t().doc.link} (Ctrl+K)" aria-label={t().doc.link} onclick={() => onapply((s, sel) => insertLink(s, sel, m.linkText))}><Icon name="link" /></button>
		<button class="tb" title={m.image} aria-label={m.image} onclick={onimage}><Icon name="image" /></button>
		<Menu title={m.table} triggerClass="tb gap-0.5 !px-1.5">
			{#snippet icon()}<Icon name="table" />{/snippet}
			{#snippet children(close)}
				<div class="p-2">
					<div class="grid grid-cols-6 gap-0.5" role="grid" aria-label={m.table}>
						{#each { length: 6 } as _, r (r)}
							{#each { length: 6 } as _, c (c)}
								<button
									class="size-5 rounded-sm border {r < gridHover[0] && c < gridHover[1] ? 'border-accent bg-accent-soft' : 'border-line bg-surface'}"
									aria-label={m.tableSize(c + 1, r + 1)}
									onmouseenter={() => (gridHover = [r + 1, c + 1])}
									onfocus={() => (gridHover = [r + 1, c + 1])}
									onclick={() => (close(), onapply((s, sel) => insertTable(s, sel, c + 1, r, (i) => m.column(i))))}
								></button>
							{/each}
						{/each}
					</div>
					<p class="mt-1.5 text-center text-xs text-muted">{gridHover[1] ? m.tableSize(gridHover[1], gridHover[0]) : m.tableHint}</p>
				</div>
			{/snippet}
		</Menu>
		<button class="tb" title={m.hr} aria-label={m.hr} onclick={() => onapply(horizontalRule)}><Icon name="hr" /></button>
	{/if}
</div>
