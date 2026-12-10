// "Delete all Mai Docs data" (Settings → Storage). The app is served from a GitHub Pages origin shared with other
// sites (fs-frost.github.io/<repo>), so the browser's "clear site data" would wipe them too. This removes only
// what Mai Docs owns: its IndexedDB database, `mai.*` keys in local/sessionStorage, `mai-*` caches and the
// service worker registered for the app's own scope. Other tabs are told to let go of the database and reload.
import { closeDb, DB_NAME, stopDb } from './db.ts';
import { CACHE_PREFIX } from '../client/pwa-core.ts';

export const KEY_PREFIX = 'mai.';
export const RESET_CHANNEL = 'mai-reset';

export const isAppKey = (k: string) => k.startsWith(KEY_PREFIX);
export const isAppCache = (k: string) => k.startsWith(CACHE_PREFIX);
/** A registration belongs to the app when its scope is exactly the app's base (`<origin><base>/`). */
export const isAppScope = (scope: string, origin: string, base: string) => scope === `${origin}${base}/`;

/** Keys of a Storage that belong to the app. */
export function appKeys(s: Pick<Storage, 'length' | 'key'>): string[] {
	const out: string[] = [];
	for (let i = 0; i < s.length; i++) {
		const k = s.key(i);
		if (k !== null && isAppKey(k)) out.push(k);
	}
	return out;
}

/** Service worker registrations of this app only (never other sites on the same origin). */
export async function appRegistrations(base: string): Promise<ServiceWorkerRegistration[]> {
	if (!('serviceWorker' in navigator)) return [];
	const regs = await navigator.serviceWorker.getRegistrations();
	return regs.filter((r) => isAppScope(r.scope, location.origin, base));
}

function deleteDatabase(name: string, timeoutMs: number): Promise<void> {
	return new Promise((resolve, reject) => {
		const req = indexedDB.deleteDatabase(name);
		// `blocked` = another tab still holds a connection; the request stays queued until it closes.
		const timer = setTimeout(() => reject(new Error('blocked')), timeoutMs);
		req.onsuccess = () => (clearTimeout(timer), resolve());
		req.onerror = () => (clearTimeout(timer), reject(req.error ?? new Error('deleteDatabase failed')));
	});
}

/** Removes every piece of Mai Docs data from this browser. Throws 'blocked' if another tab keeps the database open. */
export async function resetAppData(base: string, timeoutMs = 8000): Promise<void> {
	stopDb();
	announce('reset');
	try {
		await closeDb();
		await deleteDatabase(DB_NAME, timeoutMs);
		for (const s of [localStorage, sessionStorage]) for (const k of appKeys(s)) s.removeItem(k);
		try {
			for (const k of await caches.keys()) if (isAppCache(k)) await caches.delete(k);
		} catch {
			/* Cache API unavailable */
		}
		try {
			for (const r of await appRegistrations(base)) await r.unregister();
		} catch {
			/* no service worker */
		}
	} finally {
		// Also on failure: the other tabs must not stay covered.
		announce('done');
	}
}

function announce(msg: 'reset' | 'done') {
	if (typeof BroadcastChannel === 'undefined') return;
	const ch = new BroadcastChannel(RESET_CHANNEL);
	ch.postMessage(msg);
	ch.close();
}

/** In every tab: when another tab starts deleting the data, release the database at once (`onReset`, e.g. cover
 * the page); `onDone` when it finished (reload). */
export function listenForReset(onReset: () => void, onDone: () => void): () => void {
	if (typeof BroadcastChannel === 'undefined') return () => {};
	const ch = new BroadcastChannel(RESET_CHANNEL);
	ch.onmessage = (e) => {
		if (e.data === 'reset') {
			stopDb();
			void closeDb();
			onReset();
		} else if (e.data === 'done') onDone();
	};
	return () => ch.close();
}
