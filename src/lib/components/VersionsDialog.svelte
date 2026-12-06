<script lang="ts">
	// Version history of a file (all three editors): list of snapshots (automatic and named), a read-only summary of
	// the selected one, "Name this version", and "Restore" (the current state is saved as a version first).
	import { onMount } from 'svelte';
	import { ago, formatBytes, i18n, t } from '../i18n/index.svelte.ts';
	import { getVersion, listVersions, renameVersion, saveVersion, type VersionRecord } from '../storage/versions.ts';
	import { promptDialog, confirmDialog } from '../client/dialogs.svelte.ts';
	import { toast } from '../client/toast.svelte.ts';
	import { versionSummary } from '../storage/version-summary.ts';
	import Icon from './Icon.svelte';

	let {
		fileId,
		kind,
		readonly = false,
		current,
		onrestore,
		onclose
	}: {
		fileId: string;
		kind: 'doc' | 'sheet' | 'slides' | 'pdf';
		readonly?: boolean;
		/** Current content (saved as a version before restoring, or when naming the current state). */
		current: () => unknown;
		onrestore: (content: unknown) => Promise<void>;
		onclose: () => void;
	} = $props();

	let list = $state<Omit<VersionRecord, 'content'>[]>([]);
	let picked = $state<string | null>(null);
	let preview = $state<string[]>([]);
	let busy = $state(false);

	async function refresh() {
		list = await listVersions(fileId);
	}
	onMount(refresh);

	async function pick(id: string) {
		picked = id;
		const v = await getVersion(id);
		preview = v ? versionSummary(kind, v.content) : [];
	}

	async function nameCurrent() {
		const label = await promptDialog(t().versions.namePrompt, '', { validate: (x) => (x.trim() ? null : t().common.name) });
		if (!label?.trim()) return;
		await saveVersion(fileId, current(), { label: label.trim() });
		await refresh();
	}

	async function rename(v: Omit<VersionRecord, 'content'>) {
		const label = await promptDialog(t().versions.namePrompt, v.label ?? '');
		if (label === null) return;
		await renameVersion(v.id, label);
		await refresh();
	}

	async function restore() {
		if (!picked || readonly) return;
		const v = await getVersion(picked);
		if (!v) return;
		if (!(await confirmDialog(t().versions.confirmRestore(fmt(v.at)), { confirm: t().versions.restore }))) return;
		busy = true;
		try {
			await saveVersion(fileId, current(), { label: t().versions.beforeRestore(fmt(Date.now())) });
			await onrestore(structuredClone(v.content));
		} catch (e) {
			busy = false;
			toast.error(t().versions.restoreFailed, { detail: String((e as Error)?.message ?? e) });
		}
	}

	const fmt = (at: number) => new Date(at).toLocaleString(i18n.locale === 'es' ? 'es' : 'en', { dateStyle: 'medium', timeStyle: 'short' });
</script>

<svelte:window onkeydown={(e) => e.key === 'Escape' && (e.preventDefault(), onclose())} />

<div class="fixed inset-0 z-[80] grid place-items-center bg-black/40 p-4" role="presentation" onmousedown={(e) => e.target === e.currentTarget && onclose()}>
	<div class="flex max-h-[85vh] w-full max-w-2xl flex-col rounded-xl border border-line bg-surface shadow-2xl" role="dialog" aria-modal="true" aria-labelledby="versions-title">
		<div class="flex items-center gap-2 border-b border-line px-4 py-3">
			<h2 id="versions-title" class="flex-1 font-medium">{t().versions.title}</h2>
			{#if !readonly}<button class="btn btn-ghost text-sm" onclick={nameCurrent}><Icon name="save" size={16} />{t().versions.nameCurrent}</button>{/if}
			<button class="tb" aria-label={t().common.close} title={t().common.close} onclick={onclose}><Icon name="x" size={16} /></button>
		</div>
		<div class="grid min-h-0 flex-1 grid-cols-1 sm:grid-cols-[16rem_1fr]">
			<ul class="min-h-0 overflow-y-auto border-line p-2 sm:border-r" role="listbox" aria-label={t().versions.title}>
				{#each list as v (v.id)}
					<li>
						<div class="group flex items-center rounded-md {picked === v.id ? 'bg-accent-soft' : 'hover:bg-surface-2'}">
							<button class="min-w-0 flex-1 px-2 py-1.5 text-left" role="option" aria-selected={picked === v.id} onclick={() => pick(v.id)}>
								<span class="block truncate text-sm {v.label ? 'font-medium' : ''}">{v.label ?? fmt(v.at)}</span>
								<span class="block truncate text-xs text-faint">{v.label ? `${fmt(v.at)} · ` : ''}{v.auto ? t().versions.auto : t().versions.named} · {formatBytes(v.size)}</span>
							</button>
							{#if !readonly}<button class="tb shrink-0 opacity-0 group-hover:opacity-100 focus:opacity-100" title={t().versions.rename} aria-label={t().versions.rename} onclick={() => rename(v)}><Icon name="rename" size={14} /></button>{/if}
						</div>
					</li>
				{:else}
					<li class="p-2 text-sm text-muted">{t().versions.empty}</li>
				{/each}
			</ul>
			<div class="flex min-h-48 flex-col p-4">
				{#if picked}
					{@const v = list.find((x) => x.id === picked)}
					<p class="mb-2 text-xs text-muted">{v ? `${fmt(v.at)} · ${ago(v.at)}` : ''}</p>
					<div class="min-h-0 flex-1 overflow-y-auto rounded-lg border border-line bg-surface-2/40 p-3 text-sm whitespace-pre-wrap">
						{#each preview as line, i (i)}<p class="mb-1">{line}</p>{:else}<p class="text-muted">—</p>{/each}
					</div>
					{#if !readonly}
						<div class="mt-3 flex justify-end">
							<button class="btn btn-primary" disabled={busy} onclick={restore}><Icon name="restore" size={16} />{t().versions.restore}</button>
						</div>
					{/if}
				{:else}
					<p class="m-auto text-sm text-muted">{t().versions.pick}</p>
				{/if}
			</div>
		</div>
	</div>
</div>
