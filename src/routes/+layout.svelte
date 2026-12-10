<script lang="ts">
	import '../app.css';
	import { onMount } from 'svelte';
	import type { LayoutProps } from './$types';
	import Toaster from '#lib/components/Toaster.svelte';
	import Dialogs from '#lib/components/Dialogs.svelte';
	import UpdateNotice from '#lib/components/UpdateNotice.svelte';
	import { initTheme } from '#lib/client/theme.svelte.ts';
	import { initI18n, t } from '#lib/i18n/index.svelte.ts';
	import { registerServiceWorker } from '#lib/client/pwa.ts';
	import { initInstall } from '#lib/client/install.svelte.ts';
	import { toast } from '#lib/client/toast.svelte.ts';
	import { importFile, isSupported } from '#lib/files/open.ts';
	import { goto } from '#lib/client/nav.ts';
	import { fileRoute } from '#lib/files/create.ts';
	import { listenForReset } from '#lib/storage/reset.ts';
	import { withBase } from '#lib/client/base.ts';

	let { children }: LayoutProps = $props();
	/** Another tab is deleting all Mai Docs data: cover this page until it finishes, then reload empty. */
	let resetting = $state(false);

	initInstall();

	onMount(() => {
		initTheme();
		initI18n();
		void registerServiceWorker();
		const stopReset = listenForReset(
			() => (resetting = true),
			() => location.replace(withBase('/'))
		);
		// "Back online" only after an offline notice in this session, never on load.
		let wasOffline = false;
		const offline = () => {
			wasOffline = true;
			toast.info(t().net.offline, { detail: t().net.offlineDetail, key: 'net' });
		};
		const online = () => {
			toast.dismissKey('net');
			if (wasOffline) toast.success(t().net.online, { key: 'net' });
			wasOffline = false;
		};
		addEventListener('offline', offline);
		addEventListener('online', online);
		// Opened from the OS ("Open with Mai Docs", manifest file_handlers, Chromium).
		window.launchQueue?.setConsumer(async ({ files }) => {
			let last: string | null = null;
			let kind: import('#lib/storage/db.ts').Kind = 'doc';
			for (const h of files) {
				try {
					const file = await h.getFile();
					if (!isSupported(file.name)) {
						toast.error(t().library.unsupported(file.name));
						continue;
					}
					const { meta, warnings } = await importFile(file, h);
					for (const w of warnings) toast.warn(w);
					last = meta.id;
					kind = meta.kind;
				} catch (e) {
					toast.error(t().library.openFailed, { detail: String((e as Error)?.message ?? e) });
				}
			}
			if (last) void goto(fileRoute(kind, last));
		});
		return () => {
			stopReset();
			removeEventListener('offline', offline);
			removeEventListener('online', online);
		};
	});
</script>

<svelte:head>
	<title>{t().app.name}</title>
	<meta name="description" content={t().app.tagline} />
</svelte:head>

{@render children()}

<Toaster />
<Dialogs />
<UpdateNotice />
{#if resetting}
	<div class="fixed inset-0 z-[90] grid place-items-center bg-bg/95 p-6 text-center text-sm text-fg" role="alertdialog" aria-modal="true" aria-live="assertive" data-reset-cover>{t().settings.reset.otherTab}</div>
{/if}
