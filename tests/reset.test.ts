// "Delete all Mai Docs data" only removes the app's own data (the GitHub Pages origin is shared), and the
// assistant panel width helpers.
import 'fake-indexeddb/auto';
import { describe, expect, test } from 'bun:test';
import { appKeys, isAppCache, isAppKey, isAppScope, resetAppData } from '../src/lib/storage/reset.ts';
import { db, resumeDb } from '../src/lib/storage/db.ts';
import { clampWidth, DEFAULT_W, dragWidth, keyWidth, maxWidth, MIN_W } from '../src/lib/ai/panel-width.ts';

class MemStorage {
	m = new Map<string, string>();
	get length() {
		return this.m.size;
	}
	key(i: number) {
		return [...this.m.keys()][i] ?? null;
	}
	getItem(k: string) {
		return this.m.get(k) ?? null;
	}
	setItem(k: string, v: string) {
		this.m.set(k, v);
	}
	removeItem(k: string) {
		this.m.delete(k);
	}
}

describe('reset: only Mai Docs data', () => {
	test('ownership rules', () => {
		expect(isAppKey('mai.theme')).toBe(true);
		expect(isAppKey('mai.aiKey')).toBe(true);
		expect(isAppKey('maiz')).toBe(false);
		expect(isAppKey('otro.x')).toBe(false);
		expect(isAppCache('mai-1.2.3')).toBe(true);
		expect(isAppCache('otro-cache')).toBe(false);
		const o = 'https://fs-frost.github.io';
		expect(isAppScope(`${o}/mai-docs/`, o, '/mai-docs')).toBe(true);
		expect(isAppScope(`${o}/other/`, o, '/mai-docs')).toBe(false);
		expect(isAppScope(`${o}/`, o, '/mai-docs')).toBe(false);
		expect(isAppScope(`${o}/mai-docs-old/`, o, '/mai-docs')).toBe(false);
	});

	test('appKeys picks only mai.* keys', () => {
		const s = new MemStorage();
		s.setItem('mai.lang', 'es');
		s.setItem('otro.x', '1');
		s.setItem('mai.aiWidth', '600');
		expect(appKeys(s).sort()).toEqual(['mai.aiWidth', 'mai.lang']);
	});

	test('resetAppData deletes the app database, keys, caches and worker; leaves the rest', async () => {
		const g = globalThis as Record<string, unknown>;
		const local = new MemStorage();
		const session = new MemStorage();
		local.setItem('mai.theme', 'dark');
		local.setItem('otro.x', 'keep');
		session.setItem('mai.aiKey', 'secret');
		session.setItem('otro.s', 'keep');
		const cacheNames = new Set(['mai-1.0.0', 'otro-cache']);
		const unregistered: string[] = [];
		const regs = ['https://fs-frost.github.io/mai-docs/', 'https://fs-frost.github.io/otro/'].map((scope) => ({ scope, unregister: async () => (unregistered.push(scope), true) }));
		const saved = { localStorage: g.localStorage, sessionStorage: g.sessionStorage, caches: g.caches, location: g.location, navigator: g.navigator };
		Object.assign(g, {
			localStorage: local,
			sessionStorage: session,
			caches: { keys: async () => [...cacheNames], delete: async (k: string) => cacheNames.delete(k) },
			location: { origin: 'https://fs-frost.github.io' }
		});
		Object.defineProperty(globalThis, 'navigator', { value: { serviceWorker: { getRegistrations: async () => regs } }, configurable: true });
		try {
			// App database with data + another site's database on the same origin.
			const d = await db();
			await d.put('files', { id: 'f1', kind: 'doc', title: 'x', createdAt: 0, updatedAt: 0, size: 0 } as never);
			await new Promise<void>((res, rej) => {
				const r = indexedDB.open('otra-db', 1);
				r.onupgradeneeded = () => r.result.createObjectStore('s');
				r.onsuccess = () => (r.result.close(), res());
				r.onerror = () => rej(r.error);
			});

			await resetAppData('/mai-docs', 2000);

			const names = (await indexedDB.databases()).map((x) => x.name);
			expect(names).not.toContain('mai-docs');
			expect(names).toContain('otra-db');
			expect([...local.m.keys()]).toEqual(['otro.x']);
			expect([...session.m.keys()]).toEqual(['otro.s']);
			expect([...cacheNames]).toEqual(['otro-cache']);
			expect(unregistered).toEqual(['https://fs-frost.github.io/mai-docs/']);
			// This tab no longer reopens the database until it reloads.
			await expect(db()).rejects.toThrow();
		} finally {
			resumeDb();
			Object.assign(g, { localStorage: saved.localStorage, sessionStorage: saved.sessionStorage, caches: saved.caches, location: saved.location });
			Object.defineProperty(globalThis, 'navigator', { value: saved.navigator, configurable: true });
		}
	});
});

describe('assistant panel width', () => {
	test('clamped to 320 px … 60 % of the window', () => {
		expect(clampWidth(DEFAULT_W, 1366)).toBe(384);
		expect(clampWidth(100, 1366)).toBe(MIN_W);
		expect(clampWidth(5000, 1366)).toBe(maxWidth(1366));
		expect(maxWidth(1366)).toBe(819);
		expect(maxWidth(400)).toBe(MIN_W);
		expect(clampWidth(NaN, 1366)).toBe(DEFAULT_W);
	});
	test('dragging left widens, right narrows', () => {
		expect(dragWidth(384, 1000, 800, 1366)).toBe(584);
		expect(dragWidth(384, 1000, 1100, 1366)).toBe(MIN_W);
		expect(dragWidth(384, 1000, 0, 1366)).toBe(819);
	});
	test('keys on the handle', () => {
		expect(keyWidth(384, 'ArrowLeft', 1366)).toBe(400);
		expect(keyWidth(384, 'ArrowRight', 1366)).toBe(368);
		expect(keyWidth(384, 'Home', 1366)).toBe(MIN_W);
		expect(keyWidth(384, 'End', 1366)).toBe(819);
		expect(keyWidth(384, 'a', 1366)).toBeNull();
	});
});
