<script lang="ts">
	// Settings → AI assistant: API key (this device or this session), test, model, delete conversations.
	import { ai, clearKey, maskKey, setKey, setModel } from '../../ai/settings.svelte.ts';
	import { defaultModel, GeminiError, listModels, type ModelInfo } from '../../ai/gemini.ts';
	import { deleteAllChats } from '../../ai/chats.ts';
	import { confirmDialog } from '../../client/dialogs.svelte.ts';
	import { toast } from '../../client/toast.svelte.ts';
	import { t } from '../../i18n/index.svelte.ts';
	import Icon from '../Icon.svelte';

	let draft = $state('');
	let remember = $state(ai.remember || !ai.key);
	let show = $state(false);
	let models = $state<ModelInfo[]>([]);
	let loading = $state(false);

	const errText = (e: unknown) => (e instanceof GeminiError ? (e.kind === 'other' ? t().ai.errors.other + e.message : t().ai.errors[e.kind]) : String(e));

	async function load(key = ai.key) {
		if (!key) return;
		loading = true;
		try {
			models = await listModels(key);
			if (!ai.model || !models.some((m) => m.id === ai.model)) {
				const d = defaultModel(models);
				if (d) setModel(d);
			}
			return models.length;
		} catch (e) {
			toast.error(errText(e));
			return null;
		} finally {
			loading = false;
		}
	}

	async function save() {
		const k = draft.trim();
		if (!k) return;
		const n = await load(k);
		if (n === null) return;
		setKey(k, remember);
		draft = '';
		toast.success(`${t().ai.keySaved} — ${t().ai.testOk(n ?? 0)}`);
	}

	async function test() {
		const n = await load();
		if (n !== null && n !== undefined) toast.success(t().ai.testOk(n));
	}

	async function clearAll() {
		if (!(await confirmDialog(t().ai.clearHistoryConfirm, { danger: true }))) return;
		await deleteAllChats();
		toast.success(t().ai.historyCleared);
	}
</script>

<section id="ai" class="scroll-mt-20 rounded-xl border border-line bg-surface p-4">
	<h2 class="mb-2 flex items-center gap-2 font-medium"><Icon name="sparkles" size={18} />{t().ai.settingsTitle}</h2>
	<p class="text-sm text-muted">{t().ai.settingsIntro}</p>

	{#if ai.key}
		<p class="mt-3 text-sm">{t().ai.currentKey(maskKey(ai.key))} · <span class="text-muted">{ai.remember ? t().ai.remember : t().ai.rememberHint}</span></p>
		<div class="mt-2 flex flex-wrap gap-2">
			<button class="btn" disabled={loading} onclick={test}><Icon name="check" size={16} />{t().ai.test}</button>
			<button class="btn" onclick={() => (clearKey(), (models = []), toast.success(t().ai.keyRemoved))}><Icon name="trash" size={16} />{t().ai.removeKey}</button>
		</div>
	{/if}

	<label class="mt-4 block text-sm font-medium" for="ai-key">{t().ai.keyLabel}</label>
	<div class="mt-1 flex gap-2">
		<input id="ai-key" class="input min-w-0 flex-1 font-mono" type={show ? 'text' : 'password'} autocomplete="off" spellcheck="false" placeholder={t().ai.keyPlaceholder} bind:value={draft} onkeydown={(e) => e.key === 'Enter' && save()} />
		<button class="btn !px-2" type="button" aria-pressed={show} title={show ? 'Hide' : 'Show'} aria-label={show ? 'Hide' : 'Show'} onclick={() => (show = !show)}><Icon name={show ? 'eyeOff' : 'eye'} size={16} /></button>
		<button class="btn btn-primary" disabled={!draft.trim() || loading} onclick={save}>{t().ai.saveKey}</button>
	</div>
	<label class="mt-2 flex items-start gap-2 text-sm"><input type="checkbox" class="mt-0.5" bind:checked={remember} /><span>{t().ai.remember}<span class="block text-xs text-muted">{t().ai.rememberHint}</span></span></label>
	<p class="mt-2 rounded-lg border border-warn/40 bg-warn/8 p-2 text-xs text-muted">{t().ai.keyWarning}</p>
	<a class="mt-2 inline-block text-sm text-accent underline" href="https://aistudio.google.com/apikey" target="_blank" rel="noopener noreferrer">{t().ai.getKey}</a>

	{#if ai.key}
		<div class="mt-4 flex items-end gap-2">
			<label class="min-w-0 flex-1 text-sm font-medium"
				>{t().ai.model}
				<select class="select mt-1 w-full" value={ai.model} onchange={(e) => setModel((e.currentTarget as HTMLSelectElement).value)} onfocus={() => !models.length && load()}>
					{#if !models.some((m) => m.id === ai.model) && ai.model}<option value={ai.model}>{ai.model}</option>{/if}
					{#each models as m (m.id)}<option value={m.id}>{m.name} ({m.id})</option>{/each}
				</select></label
			>
			<button class="btn" disabled={loading} onclick={() => load()}>{t().ai.loadModels}</button>
		</div>
		<p class="mt-1 text-xs text-muted">{t().ai.modelHint}</p>
	{/if}

	<button class="btn mt-4" onclick={clearAll}><Icon name="trash" size={16} />{t().ai.clearHistory}</button>
</section>
