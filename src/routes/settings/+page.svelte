<script lang="ts">
	// Settings in 4 categories (general, storage, ai, about), one at a time, chosen by the URL hash so links such as
	// /settings#ai and /settings#storage open their category. Side menu on wide screens, tabs on narrow ones.
	import { onMount } from 'svelte';
	import { version } from '$app/env';
	import AppHeader from '#lib/components/AppHeader.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import Row from '#lib/components/settings/Row.svelte';
	import { i18n, setLangPref, t, formatBytes, type LangPref } from '#lib/i18n/index.svelte.ts';
	import { setTheme, theme, type ThemeMode } from '#lib/client/theme.svelte.ts';
	import { install, isIos, promptInstall } from '#lib/client/install.svelte.ts';
	import { toast } from '#lib/client/toast.svelte.ts';
	import { exportLibrary, importLibrary } from '#lib/files/backup.ts';
	import { download } from '#lib/files/save.ts';
	import AiSettings from '#lib/components/ai/AiSettings.svelte';
	import ResetDataDialog from '#lib/components/settings/ResetDataDialog.svelte';

	type Cat = 'general' | 'storage' | 'ai' | 'about';
	const CATS: Cat[] = ['general', 'storage', 'ai', 'about'];
	const fromHash = (): Cat => {
		const h = location.hash.slice(1) as Cat;
		return CATS.includes(h) ? h : 'general';
	};

	let cat = $state<Cat>(fromHash());
	let usage = $state<{ used: number; quota: number } | null>(null);
	let persisted = $state<boolean | null>(null);
	let resetOpen = $state(false);

	function pick(c: Cat) {
		cat = c;
		// Replace, not push: switching categories must not fill the back button history.
		history.replaceState(history.state, '', `${location.pathname}${location.search}${c === 'general' ? '' : `#${c}`}`);
		window.scrollTo(0, 0);
	}

	async function measure() {
		try {
			const e = await navigator.storage?.estimate?.();
			if (e) usage = { used: e.usage ?? 0, quota: e.quota ?? 0 };
			persisted = (await navigator.storage?.persisted?.()) ?? null;
		} catch {
			/* not supported */
		}
	}

	onMount(() => {
		void measure();
		const onHash = () => (cat = fromHash());
		window.addEventListener('hashchange', onHash);
		return () => window.removeEventListener('hashchange', onHash);
	});

	async function askPersist() {
		try {
			persisted = (await navigator.storage?.persist?.()) ?? false;
		} catch {
			persisted = false;
		}
	}

	async function backup() {
		const blob = await exportLibrary();
		const d = new Date().toISOString().slice(0, 10);
		download(blob, `mai-docs-${d}.zip`);
		toast.success(t().library.backupDone);
	}

	function restore() {
		const input = document.createElement('input');
		input.type = 'file';
		input.accept = '.zip,application/zip';
		input.onchange = async () => {
			const f = input.files?.[0];
			if (!f) return;
			try {
				const n = await importLibrary(f);
				toast.success(t().library.backupRestored(n));
				void measure();
			} catch {
				toast.error(t().library.backupInvalid);
			}
		};
		input.click();
	}

	const cats = $derived<{ id: Cat; label: string; icon: 'gear' | 'database' | 'sparkles' | 'info' }[]>([
		{ id: 'general', label: t().settings.general, icon: 'gear' },
		{ id: 'storage', label: t().settings.storage, icon: 'database' },
		{ id: 'ai', label: t().ai.navLabel, icon: 'sparkles' },
		{ id: 'about', label: t().settings.about, icon: 'info' }
	]);
	const langs = $derived<{ id: LangPref; label: string }[]>([
		{ id: 'system', label: t().settings.langSystem },
		{ id: 'es', label: 'Español' },
		{ id: 'en', label: 'English' }
	]);
	const themes = $derived<{ id: ThemeMode; label: string; icon: 'sun' | 'moon' | 'monitor' }[]>([
		{ id: 'light', label: t().settings.themeLight, icon: 'sun' },
		{ id: 'dark', label: t().settings.themeDark, icon: 'moon' },
		{ id: 'system', label: t().settings.themeSystem, icon: 'monitor' }
	]);
	const ratio = $derived(usage ? Math.min(1, usage.used / Math.max(1, usage.quota)) : 0);
</script>

{#snippet segmented<T extends string>(label: string, items: { id: T; label: string; icon?: 'sun' | 'moon' | 'monitor' }[], value: T, onpick: (v: T) => void)}
	<div class="flex flex-wrap rounded-lg border border-line bg-surface-2/50 p-0.5" role="radiogroup" aria-label={label}>
		{#each items as it (it.id)}
			<button role="radio" aria-checked={value === it.id} class="flex items-center gap-1.5 rounded-md px-3 py-1 text-sm {value === it.id ? 'bg-surface font-medium text-fg shadow-sm' : 'text-muted hover:text-fg'}" onclick={() => onpick(it.id)}>
				{#if it.icon}<Icon name={it.icon} size={15} />{/if}{it.label}
			</button>
		{/each}
	</div>
{/snippet}

{#snippet heading(title: string, icon: 'gear' | 'database' | 'info')}
	<h2 class="flex items-center gap-2 text-lg font-semibold"><Icon name={icon} size={20} />{title}</h2>
{/snippet}

<AppHeader />

<main class="mx-auto max-w-5xl px-4 pt-6 pb-10" data-stable-gutter>
	<h1 class="mb-4 text-xl font-semibold">{t().settings.title}</h1>

	<div class="flex flex-col gap-5 md:flex-row md:gap-8">
		<!-- Categories: tabs on narrow screens, side menu on wide ones. -->
		<nav class="-mx-4 overflow-x-auto px-4 md:mx-0 md:w-52 md:shrink-0 md:overflow-visible md:px-0" aria-label={t().settings.sections}>
			<ul class="flex border-b border-line md:sticky md:gap-1 md:top-20 md:flex-col md:border-b-0">
				{#each cats as c (c.id)}
					<li>
						<a
							href="#{c.id}"
							aria-current={cat === c.id ? 'page' : undefined}
							class="-mb-px flex items-center gap-2 border-b-2 px-2 py-2 sm:px-2.5 md:px-3 text-sm whitespace-nowrap md:mb-0 md:rounded-md md:border-b-0 {cat === c.id
								? 'border-accent font-medium text-accent md:bg-accent-soft'
								: 'border-transparent text-muted hover:text-fg md:hover:bg-surface-2'}"
							onclick={(e) => (e.preventDefault(), pick(c.id))}
						>
							<span class="hidden sm:contents"><Icon name={c.icon} size={16} /></span>{c.label}
						</a>
					</li>
				{/each}
			</ul>
		</nav>

		<section class="min-w-0 flex-1 md:max-w-2xl">
			{#if cat === 'general'}
				<div class="space-y-5">
					{@render heading(t().settings.general, 'gear')}
					<div class="divide-y divide-line rounded-xl border border-line bg-surface">
						<Row label={t().settings.language} hint={t().settings.languageHint}>
							{@render segmented(t().settings.language, langs, i18n.pref, setLangPref)}
						</Row>
						<Row label={t().settings.theme} hint={t().settings.themeHint}>
							{@render segmented(t().settings.theme, themes, theme.mode, setTheme)}
						</Row>
					</div>
				</div>
			{:else if cat === 'storage'}
				<div class="space-y-5">
					{@render heading(t().settings.storage, 'database')}
					<div class="divide-y divide-line rounded-xl border border-line bg-surface">
						{#if usage}
							<Row label={t().settings.space} hint={t().settings.spaceHint}>
								<div class="w-full sm:w-64">
									<p class="text-sm sm:text-right">{t().settings.used(formatBytes(usage.used), formatBytes(usage.quota))}</p>
									<div class="mt-1.5 h-2 overflow-hidden rounded-full bg-surface-2">
										<div class="h-full rounded-full {ratio >= 0.95 ? 'bg-bad' : ratio >= 0.8 ? 'bg-warn' : 'bg-accent'}" style="width:{Math.max(1, ratio * 100)}%"></div>
									</div>
								</div>
							</Row>
						{/if}
						{#if persisted !== null}
							<Row label={t().settings.persistence} hint={persisted ? t().settings.persistent : t().settings.notPersistentDetail}>
								{#if persisted}
									<span class="flex items-center gap-1.5 text-sm text-ok"><Icon name="check" size={16} />{t().settings.persistentShort}</span>
								{:else}
									<div class="flex flex-col gap-1.5 sm:items-end">
										<span class="flex items-center gap-1.5 text-sm font-medium text-warn"><Icon name="info" size={15} />{t().settings.notPersistent}</span>
										<button class="btn" onclick={askPersist}>{t().settings.askPersist}</button>
									</div>
								{/if}
							</Row>
						{/if}
						<Row label={t().settings.backup} hint={t().settings.backupHint}>
							<button class="btn" onclick={backup}><Icon name="download" size={16} />{t().library.backupExport}</button>
							<button class="btn" onclick={restore}><Icon name="upload" size={16} />{t().library.backupImport}</button>
						</Row>
						<Row label={t().settings.reset.label} hint={t().settings.reset.hint}>
							<button class="btn text-bad" onclick={() => (resetOpen = true)} data-reset-open><Icon name="trash" size={16} />{t().settings.reset.button}</button>
						</Row>
					</div>
				</div>
			{:else if cat === 'ai'}
				<AiSettings />
			{:else}
				<div class="space-y-5">
					{@render heading(t().settings.about, 'info')}
					<div class="divide-y divide-line rounded-xl border border-line bg-surface">
						<Row label={t().settings.install} hint={install.installed ? undefined : t().settings.installHint2}>
							{#if install.installed}
								<span class="flex items-center gap-1.5 text-sm text-ok"><Icon name="check" size={16} />{t().settings.installed}</span>
							{:else if install.available}
								<button class="btn btn-primary" onclick={promptInstall}><Icon name="install" size={16} />{t().settings.install}</button>
							{:else if isIos()}
								<span class="text-sm text-muted">{t().settings.installIos}</span>
							{:else}
								<span class="text-sm text-muted">{t().settings.installHint}</span>
							{/if}
						</Row>
						<Row label={t().settings.versionLabel}>
							<span class="text-sm text-muted">{t().app.name} {version}</span>
						</Row>
						<Row label={t().settings.offline} hint={t().settings.offlineReady} />
					</div>
				</div>
			{/if}
		</section>
	</div>
</main>

{#if resetOpen}<ResetDataDialog onclose={() => (resetOpen = false)} onbackup={backup} />{/if}
