<script lang="ts">
	// Settings → Storage → "Delete all Mai Docs data": warns, offers a backup, and needs the confirmation word typed.
	// Only the app's own data goes (`storage/reset.ts`); the GitHub Pages origin is shared with other sites.
	import { onMount } from 'svelte';
	import { t } from '../../i18n/index.svelte.ts';
	import { base, withBase } from '../../client/base.ts';
	import { resetAppData } from '../../storage/reset.ts';
	import { toast } from '../../client/toast.svelte.ts';
	import Icon from '../Icon.svelte';

	let { onclose, onbackup }: { onclose: () => void; onbackup: () => Promise<void> } = $props();

	let typed = $state('');
	let working = $state(false);
	let backingUp = $state(false);
	let field = $state<HTMLInputElement>();
	const ok = $derived(typed.trim().toUpperCase() === t().settings.reset.word);

	onMount(() => field?.focus());

	async function backup() {
		backingUp = true;
		try {
			await onbackup();
		} finally {
			backingUp = false;
		}
	}

	async function run(e: Event) {
		e.preventDefault();
		if (!ok || working) return;
		working = true;
		try {
			await resetAppData(base);
			location.replace(withBase('/'));
		} catch (err) {
			working = false;
			const blocked = (err as Error)?.message === 'blocked';
			toast.error(blocked ? t().settings.reset.blocked : t().settings.reset.failed, { detail: blocked ? undefined : String((err as Error)?.message ?? err) });
			// This tab stopped using the database: start over from a fresh page.
			setTimeout(() => location.reload(), 2500);
		}
	}
</script>

<svelte:window onkeydown={(e) => e.key === 'Escape' && !working && (e.preventDefault(), onclose())} />

<div class="fixed inset-0 z-[80] grid place-items-center bg-black/40 p-4" role="presentation" onmousedown={(e) => e.target === e.currentTarget && !working && onclose()}>
	<div class="w-full max-w-md" role="dialog" aria-modal="true" aria-labelledby="reset-title" aria-describedby="reset-body">
	<form class="rounded-xl border border-line bg-surface p-5 shadow-2xl" onsubmit={run} data-reset-dialog>
		<h2 id="reset-title" class="mb-2 flex items-center gap-2 text-base font-semibold text-bad"><Icon name="trash" size={18} />{t().settings.reset.title}</h2>
		<p id="reset-body" class="mb-4 text-sm leading-relaxed text-muted">{t().settings.reset.body}</p>
		<button type="button" class="btn mb-4" onclick={backup} disabled={backingUp || working}><Icon name="download" size={16} />{t().settings.reset.backupFirst}</button>
		<label class="block text-sm">
			<span class="mb-1 block font-medium">{t().settings.reset.typeLabel(t().settings.reset.word)}</span>
			<input bind:this={field} bind:value={typed} class="input w-full" autocomplete="off" spellcheck="false" disabled={working} data-reset-word />
		</label>
		<div class="mt-5 flex justify-end gap-2">
			<button type="button" class="btn" onclick={onclose} disabled={working}>{t().common.cancel}</button>
			<button type="submit" class="btn btn-danger" disabled={!ok || working} data-reset-confirm>{working ? t().settings.reset.working : t().settings.reset.confirm}</button>
		</div>
	</form>
	</div>
</div>
