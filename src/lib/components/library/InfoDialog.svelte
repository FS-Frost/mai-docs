<script lang="ts">
	// "File information" / "Folder information": type, size, location, dates and saved versions (files) or the
	// live contents of the subtree (folders). Read-only.
	import { formatBytes, t } from '../../i18n/index.svelte.ts';
	import type { FileMeta, Folder } from '../../storage/db.ts';
	import { fileVisible, folderMap, folderVisible, isWithin, parentOf, pathOf } from '../../storage/tree.ts';
	import { listVersions } from '../../storage/versions.ts';
	import Icon from '../Icon.svelte';
	import { KIND_ICON } from '../../files/kinds.ts';

	let {
		target,
		folders,
		files,
		onclose
	}: { target: { type: 'file'; file: FileMeta } | { type: 'folder'; folder: Folder }; folders: Folder[]; files: FileMeta[]; onclose: () => void } = $props();

	const map = $derived(folderMap(folders));
	const parent = $derived(target.type === 'file' ? target.file.folderId : target.folder.parentId);
	const location = $derived([t().library.title, ...pathOf(map, parentOf(map, parent)).map((f) => f.name)].join(' › '));
	const created = $derived(target.type === 'file' ? target.file.createdAt : target.folder.createdAt);
	const updated = $derived(target.type === 'file' ? target.file.updatedAt : target.folder.updatedAt);

	/** Live contents of a folder's subtree (trashed items and everything under trashed subfolders left out). */
	const inside = $derived.by(() => {
		if (target.type !== 'folder') return null;
		const id = target.folder.id;
		const fs = folders.filter((f) => f.id !== id && folderVisible(map, f) && isWithin(map, f.id, id));
		const fl = files.filter((f) => fileVisible(map, f) && !!f.folderId && isWithin(map, f.folderId, id));
		return { folders: fs.length, files: fl.length, size: fl.reduce((s, f) => s + f.size, 0) };
	});

	let versions = $state<number | null>(null);
	$effect(() => {
		if (target.type !== 'file') return;
		let live = true;
		void listVersions(target.file.id).then((v) => live && (versions = v.length));
		return () => {
			live = false;
		};
	});

	const fmt = (ms: number) => new Date(ms).toLocaleString();
	const rows = $derived(
		[
			[t().library.colType, target.type === 'file' ? t().kind[target.file.kind] : t().library.folder],
			[t().library.colSize, target.type === 'file' ? formatBytes(target.file.size) : formatBytes(inside?.size ?? 0)],
			inside ? [t().library.infoContents, t().library.infoInside(inside.files, inside.folders)] : null,
			[t().library.location, location],
			[t().library.sortCreated, fmt(created)],
			[t().library.colModified, fmt(updated)],
			target.type === 'file' && target.file.origin ? [t().library.infoOrigin, target.file.origin.name] : null,
			target.type === 'file' ? [t().library.infoVersions, versions === null ? '…' : String(versions)] : null
		].filter((r): r is [string, string] => !!r)
	);

	let dlg = $state<HTMLDivElement>();
	$effect(() => {
		queueMicrotask(() => dlg?.querySelector<HTMLElement>('button')?.focus());
	});
</script>

<svelte:window onkeydown={(e) => e.key === 'Escape' && (e.preventDefault(), onclose())} />

<div class="fixed inset-0 z-[80] grid place-items-center bg-black/40 p-4" role="presentation" onmousedown={(e) => e.target === e.currentTarget && onclose()}>
	<div bind:this={dlg} class="flex max-h-[80vh] w-full max-w-md flex-col rounded-xl border border-line bg-surface shadow-2xl" role="dialog" aria-modal="true" aria-labelledby="info-title">
		<div class="flex items-center gap-2 px-5 pt-4 pb-2">
			<Icon name={target.type === 'folder' ? 'folder' : KIND_ICON[target.file.kind]} />
			<h2 id="info-title" class="min-w-0 flex-1 truncate font-medium">{target.type === 'file' ? target.file.title : target.folder.name}</h2>
		</div>
		<dl class="grid min-h-0 grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 overflow-y-auto px-5 py-2 text-sm">
			{#each rows as [label, value] (label)}
				<dt class="text-muted">{label}</dt>
				<dd class="min-w-0 break-words">{value}</dd>
			{/each}
		</dl>
		<div class="flex justify-end border-t border-line px-5 py-3">
			<button type="button" class="btn" onclick={onclose}>{t().common.close}</button>
		</div>
	</div>
</div>
