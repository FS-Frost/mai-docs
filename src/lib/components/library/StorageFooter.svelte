<script lang="ts">
	// Library footer: browser storage used / available with a breakdown (files, trash, the rest) and a warning when the
	// storage is not persistent. Hidden when navigator.storage.estimate is not available.
	import { onMount } from 'svelte';
	import Icon from '../Icon.svelte';
	import { formatBytes, t } from '../../i18n/index.svelte.ts';
	import { withBase } from '../../client/base.ts';
	import { storageSummary } from '../../storage/usage.ts';

	let { files, trash }: { files: number; trash: number } = $props();

	let est = $state<{ used: number; quota: number } | null>(null);
	let persisted = $state<boolean | null>(null);
	let open = $state(false);
	let root = $state<HTMLDivElement>();

	async function measure() {
		try {
			const e = await navigator.storage?.estimate?.();
			if (e) est = { used: e.usage ?? 0, quota: e.quota ?? 0 };
			persisted = (await navigator.storage?.persisted?.()) ?? null;
		} catch {
			/* not supported */
		}
	}

	onMount(() => {
		void measure();
		const away = (e: PointerEvent) => open && !root?.contains(e.target as Node) && (open = false);
		document.addEventListener('pointerdown', away);
		return () => document.removeEventListener('pointerdown', away);
	});

	// The library changed (sizes passed in): measure again, debounced (the estimate lags the writes a little).
	let timer: ReturnType<typeof setTimeout> | undefined;
	$effect(() => {
		void files;
		void trash;
		clearTimeout(timer);
		timer = setTimeout(measure, 600);
		return () => clearTimeout(timer);
	});

	const s = $derived(est ? storageSummary(est.used, est.quota, files, trash) : null);
	const barColor = $derived(s?.level === 'full' ? 'bg-bad' : s?.level === 'warn' ? 'bg-warn' : 'bg-accent');
	const rows = $derived(
		s
			? [
					{ label: t().library.storageFiles, value: s.files, color: 'bg-accent' },
					{ label: t().library.storageTrash, value: s.trash, color: 'bg-muted' },
					{ label: t().library.storageOther, value: s.other, color: 'bg-faint' }
				]
			: []
	);
</script>

<svelte:window onkeydown={(e) => open && e.key === 'Escape' && (open = false)} />

{#if s}
	<div bind:this={root} class="relative mt-6 flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-line pt-3 text-xs text-muted">
		<button
			class="flex min-w-0 items-center gap-2 rounded px-1 py-0.5 hover:bg-surface-2 hover:text-fg"
			aria-expanded={open}
			aria-label={t().library.storageDetail}
			title={t().library.storageDetail}
			onclick={() => (open = !open)}
		>
			<Icon name="database" size={14} />
			<span class="h-1.5 w-20 shrink-0 overflow-hidden rounded-full bg-surface-2 sm:w-28">
				<span class="block h-full rounded-full {barColor}" style="width:{Math.max(2, s.ratio * 100)}%"></span>
			</span>
			<span class="truncate">{t().library.storageUsed(formatBytes(s.used), formatBytes(s.free))}</span>
		</button>
		{#if s.level !== 'ok'}
			<a class="font-medium {s.level === 'full' ? 'text-bad' : 'text-warn'} hover:underline" href={withBase('/settings#storage')}>
				{s.level === 'full' ? t().library.storageFull : t().library.storageLow} · {t().library.storageFree}
			</a>
		{/if}
		{#if persisted === false}
			<a class="text-warn" href={withBase('/settings#storage')} title={t().library.storageNotPersistent} aria-label={t().library.storageNotPersistent}><Icon name="info" size={14} /></a>
		{/if}

		{#if open}
			<div class="absolute bottom-full left-0 z-30 mb-2 w-72 max-w-[calc(100vw-2rem)] rounded-lg border border-line bg-surface p-3 text-sm text-fg shadow-xl" role="dialog" aria-label={t().library.storageDetail}>
				<p class="mb-2 font-medium">{t().library.storageUsed(formatBytes(s.used), formatBytes(s.free))}</p>
				<ul class="space-y-1">
					{#each rows as r (r.label)}
						<li class="flex items-center gap-2">
							<span class="size-2 shrink-0 rounded-full {r.color}"></span>
							<span class="flex-1 truncate text-muted">{r.label}</span>
							<span class="tabular-nums">{formatBytes(r.value)}</span>
						</li>
					{/each}
				</ul>
				<p class="mt-2 text-xs text-faint">{t().library.storageOtherHint}</p>
				{#if persisted === false}<p class="mt-2 flex gap-1.5 text-xs text-warn"><Icon name="info" size={14} class="mt-px shrink-0" />{t().library.storageNotPersistent}</p>{/if}
				<a class="mt-2 inline-block text-xs text-accent hover:underline" href={withBase('/settings#storage')}>{t().library.storageSettings}</a>
			</div>
		{/if}
	</div>
{/if}
