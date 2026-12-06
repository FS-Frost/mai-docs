// Assistant settings in this browser. The API key lives in localStorage when "remember on this device" is on,
// otherwise in sessionStorage (gone when the browser session ends). It never goes into backups, versions or logs.

const KEY = 'mai.geminiKey';
const MODEL = 'mai.geminiModel';
const CONSENT = 'mai.aiConsent';

function read(k: string, store: 'local' | 'session'): string {
	try {
		return (store === 'local' ? localStorage : sessionStorage).getItem(k) ?? '';
	} catch {
		return '';
	}
}

function initial() {
	const local = read(KEY, 'local');
	return { key: local || read(KEY, 'session'), remember: !!local, model: read(MODEL, 'local'), consent: read(CONSENT, 'local') === '1' };
}

export const ai = $state(typeof window === 'undefined' ? { key: '', remember: false, model: '', consent: false } : initial());

/** Re-reads the stored settings: changed in another tab (storage event) or page restored from the bfcache. */
export function refreshAi() {
	Object.assign(ai, initial());
}
if (typeof window !== 'undefined') {
	window.addEventListener('storage', (e) => {
		if (!e.key || e.key.startsWith('mai.gemini') || e.key === CONSENT) refreshAi();
	});
	window.addEventListener('pageshow', (e) => {
		if (e.persisted) refreshAi();
	});
}

export function setKey(key: string, remember: boolean) {
	const k = key.trim();
	try {
		localStorage.removeItem(KEY);
		sessionStorage.removeItem(KEY);
		if (k) (remember ? localStorage : sessionStorage).setItem(KEY, k);
	} catch {
		/* storage disabled: kept in memory for this page */
	}
	ai.key = k;
	ai.remember = remember;
}

export function clearKey() {
	setKey('', false);
}

export function setModel(model: string) {
	ai.model = model;
	try {
		localStorage.setItem(MODEL, model);
	} catch {
		/* ignore */
	}
}

export function giveConsent() {
	ai.consent = true;
	try {
		localStorage.setItem(CONSENT, '1');
	} catch {
		/* ignore */
	}
}

/** The assistant asks again before the next question. */
export function revokeConsent() {
	ai.consent = false;
	try {
		localStorage.removeItem(CONSENT);
	} catch {
		/* ignore */
	}
}

/** Masked key for display (first 4 + last 4). */
export const maskKey = (k: string) => (k.length > 10 ? `${k.slice(0, 4)}…${k.slice(-4)}` : k ? '••••' : '');
