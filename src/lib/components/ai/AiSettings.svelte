<script module lang="ts">
	// Result of the last key check in this page session (kept while switching settings categories).
	type Status = { kind: 'unknown' } | { kind: 'ok'; models: number } | { kind: 'error'; message: string };
	let status = $state<Status>({ kind: 'unknown' });
</script>

<script lang="ts">
	// Settings → AI assistant. No key: 3-step setup. With a key: status, key (test / change / remove / where it is kept),
	// model, privacy and data (consent with revoke, delete conversations).
	import { ai, clearKey, maskKey, revokeConsent, setKey, setModel } from '../../ai/settings.svelte.ts';
	import { defaultModel, GeminiError, listModels, type ModelInfo } from '../../ai/gemini.ts';
	import { deleteAllChats } from '../../ai/chats.ts';
	import { confirmDialog } from '../../client/dialogs.svelte.ts';
	import { toast } from '../../client/toast.svelte.ts';
	import { t } from '../../i18n/index.svelte.ts';
	import Icon from '../Icon.svelte';
	import Row from '../settings/Row.svelte';

	let draft = $state('');
	let remember = $state(true);
	let show = $state(false);
	let changing = $state(false);
	let models = $state<ModelInfo[]>([]);
	let loading = $state(false);

	const errText = (e: unknown) => (e instanceof GeminiError ? (e.kind === 'other' ? t().ai.errors.other + e.message : t().ai.errors[e.kind]) : String(e));

	/** Lists the models with `key`; updates the status. Returns the count, or null on error. */
	async function load(key = ai.key): Promise<number | null> {
		if (!key) return null;
		loading = true;
		try {
			const list = await listModels(key);
			models = list;
			status = { kind: 'ok', models: list.length };
			return list.length;
		} catch (e) {
			const message = errText(e);
			if (key === ai.key) status = { kind: 'error', message };
			toast.error(message);
			return null;
		} finally {
			loading = false;
		}
	}

	function pickDefaultModel() {
		if (!ai.model || !models.some((m) => m.id === ai.model)) {
			const d = defaultModel(models);
			if (d) setModel(d);
		}
	}

	async function save() {
		const k = draft.trim();
		if (!k || loading) return;
		const n = await load(k);
		if (n === null) return;
		setKey(k, changing ? ai.remember : remember);
		pickDefaultModel();
		draft = '';
		show = false;
		changing = false;
		toast.success(`${t().ai.keySaved} — ${t().ai.testOk(n)}`);
	}

	async function test() {
		const n = await load();
		if (n !== null) {
			pickDefaultModel();
			toast.success(t().ai.testOk(n));
		}
	}

	function remove() {
		clearKey();
		models = [];
		status = { kind: 'unknown' };
		changing = false;
		toast.success(t().ai.keyRemoved);
	}

	function revoke() {
		revokeConsent();
		toast.success(t().ai.consentRevoked);
	}

	async function clearAll() {
		if (!(await confirmDialog(t().ai.clearHistoryConfirm, { danger: true }))) return;
		await deleteAllChats();
		toast.success(t().ai.historyCleared);
	}
</script>

{#snippet keyInput(id: string)}
	<div class="flex w-full min-w-0 gap-2">
		<!-- svelte-ignore a11y_autofocus -->
		<input
			{id}
			class="input min-w-0 flex-1 font-mono"
			type={show ? 'text' : 'password'}
			autocomplete="off"
			spellcheck="false"
			autofocus={changing}
			placeholder={t().ai.keyPlaceholder}
			bind:value={draft}
			onkeydown={(e) => {
				if (e.key === 'Enter') save();
				else if (e.key === 'Escape' && changing) changing = false;
			}}
		/>
		<button class="btn !px-2" type="button" aria-pressed={show} title={show ? t().ai.hideKey : t().ai.showKey} aria-label={show ? t().ai.hideKey : t().ai.showKey} onclick={() => (show = !show)}>
			<Icon name={show ? 'eyeOff' : 'eye'} size={16} />
		</button>
	</div>
{/snippet}

<div class="space-y-5">
	<div>
		<h2 class="flex items-center gap-2 text-lg font-semibold"><Icon name="sparkles" size={20} />{t().ai.settingsTitle}</h2>
		<p class="mt-1 text-sm text-muted">{t().ai.settingsIntro}</p>
	</div>

	{#if !ai.key}
		<!-- Setup -->
		<ol class="divide-y divide-line rounded-xl border border-line bg-surface">
			<li class="flex gap-3 px-4 py-3.5">
				<span class="grid size-6 shrink-0 place-items-center rounded-full bg-accent-soft text-xs font-semibold text-accent">1</span>
				<div class="min-w-0">
					<p class="text-sm font-medium">{t().ai.stepGet}</p>
					<p class="mt-0.5 text-xs text-muted">{t().ai.stepGetHint}</p>
					<a class="btn mt-2" href="https://aistudio.google.com/apikey" target="_blank" rel="noopener noreferrer">{t().ai.getKey}<Icon name="external" size={14} /></a>
				</div>
			</li>
			<li class="flex gap-3 px-4 py-3.5">
				<span class="grid size-6 shrink-0 place-items-center rounded-full bg-accent-soft text-xs font-semibold text-accent">2</span>
				<div class="min-w-0 flex-1">
					<label class="text-sm font-medium" for="ai-key">{t().ai.stepPaste}</label>
					<div class="mt-2">{@render keyInput('ai-key')}</div>
				</div>
			</li>
			<li class="flex gap-3 px-4 py-3.5">
				<span class="grid size-6 shrink-0 place-items-center rounded-full bg-accent-soft text-xs font-semibold text-accent">3</span>
				<div class="min-w-0 flex-1">
					<p class="text-sm font-medium">{t().ai.stepStore}</p>
					<label class="mt-2 flex items-start gap-2 text-sm"><input type="checkbox" class="mt-0.5" bind:checked={remember} /><span>{t().ai.remember}<span class="block text-xs text-muted">{t().ai.rememberHint}</span></span></label>
					<p class="mt-3 rounded-lg border border-warn/40 bg-warn/8 px-3 py-2 text-xs text-muted">{t().ai.keyWarning}</p>
				</div>
			</li>
			<li class="flex justify-end px-4 py-3">
				<button class="btn btn-primary" disabled={!draft.trim() || loading} onclick={save}>{loading ? t().common.loading : t().ai.connect}</button>
			</li>
		</ol>
	{:else}
		<!-- Status -->
		<div
			class="flex items-center gap-3 rounded-xl border px-4 py-3 text-sm {status.kind === 'ok'
				? 'border-ok/40 bg-ok/8'
				: status.kind === 'error'
					? 'border-bad/40 bg-bad/8'
					: 'border-line bg-surface'}"
			role="status"
		>
			<span class="size-2.5 shrink-0 rounded-full {status.kind === 'ok' ? 'bg-ok' : status.kind === 'error' ? 'bg-bad' : 'bg-faint'}"></span>
			<div class="min-w-0 flex-1">
				<p class="font-medium">{status.kind === 'ok' ? t().ai.statusOk(status.models) : status.kind === 'error' ? t().ai.statusError : t().ai.statusSaved}</p>
				{#if status.kind === 'error'}<p class="mt-0.5 text-xs text-muted">{status.message}</p>{/if}
			</div>
			<button class="btn shrink-0" disabled={loading} onclick={test}><Icon name="check" size={16} />{loading ? t().common.loading : t().ai.test}</button>
		</div>

		<!-- Key and model -->
		<div class="divide-y divide-line rounded-xl border border-line bg-surface">
			<Row label={t().ai.keyRow} hint={ai.remember ? t().ai.storedDevice : t().ai.storedSession} top={changing}>
				{#if changing}
					<div class="flex w-full flex-col gap-2 sm:w-80">
						{@render keyInput('ai-key-new')}
						<div class="flex justify-end gap-2">
							<button class="btn" onclick={() => ((changing = false), (draft = ''))}>{t().common.cancel}</button>
							<button class="btn btn-primary" disabled={!draft.trim() || loading} onclick={save}>{t().ai.saveKey}</button>
						</div>
					</div>
				{:else}
					<code class="rounded bg-surface-2 px-2 py-1 text-xs">{maskKey(ai.key)}</code>
					<button class="btn" onclick={() => ((changing = true), (draft = ''), (show = false))}>{t().ai.change}</button>
					<button class="btn btn-ghost text-bad" onclick={remove}>{t().ai.removeKey}</button>
				{/if}
			</Row>
			<Row label={t().ai.remember} hint={t().ai.rememberHint}>
				<input type="checkbox" checked={ai.remember} aria-label={t().ai.remember} onchange={(e) => setKey(ai.key, (e.currentTarget as HTMLInputElement).checked)} />
			</Row>
			<Row label={t().ai.model} hint={t().ai.modelHint}>
				<select class="select max-w-full sm:w-64" aria-label={t().ai.model} value={ai.model} onchange={(e) => setModel((e.currentTarget as HTMLSelectElement).value)} onfocus={() => !models.length && load()}>
					{#if !models.some((m) => m.id === ai.model) && ai.model}<option value={ai.model}>{ai.model}</option>{/if}
					{#each models as m (m.id)}<option value={m.id}>{m.name}</option>{/each}
				</select>
				<button class="tb" disabled={loading} title={t().ai.loadModels} aria-label={t().ai.loadModels} onclick={() => load()}><Icon name="rotate" size={16} /></button>
			</Row>
		</div>
	{/if}

	<!-- Privacy and data -->
	<div>
		<h3 class="mb-2 text-sm font-semibold">{t().ai.privacy}</h3>
		<div class="divide-y divide-line rounded-xl border border-line bg-surface">
			<Row label={t().ai.consentRow} hint={ai.consent ? t().ai.consentGiven : t().ai.consentNot}>
				{#if ai.consent}<button class="btn" onclick={revoke}>{t().ai.revokeConsent}</button>{/if}
			</Row>
			<Row label={t().ai.conversations} hint={t().ai.conversationsHint}>
				<button class="btn text-bad" onclick={clearAll}><Icon name="trash" size={16} />{t().ai.deleteAll}</button>
			</Row>
		</div>
	</div>
</div>
