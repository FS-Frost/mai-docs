// Version history (local, like Google's "Version history"): snapshots of a file's JSON content in IndexedDB.
// Automatic ones when a file is opened (if it changed) and at most every AUTO_EVERY while editing; named ones on
// demand. Automatic snapshots beyond MAX_AUTO per file are dropped (named ones are kept). Restoring first snapshots the
// current state, so a restore can itself be undone.
import { db, uid, type VersionRecord } from './db.ts';

export type { VersionRecord };

export const AUTO_EVERY = 10 * 60 * 1000;
export const MAX_AUTO = 30;

const json = (c: unknown) => {
	try {
		return JSON.stringify(c);
	} catch {
		return '';
	}
};

/** Versions of a file, newest first (without loading their content). */
export async function listVersions(fileId: string): Promise<Omit<VersionRecord, 'content'>[]> {
	const all = await (await db()).getAllFromIndex('versions', 'fileId', fileId);
	return all.sort((a, b) => b.at - a.at).map(({ content: _c, ...rest }) => rest);
}

export async function getVersion(id: string) {
	return (await db()).get('versions', id);
}

/** Saves a snapshot. Returns null when the content is identical to the newest version (nothing to keep). */
export async function saveVersion(fileId: string, content: unknown, opts: { label?: string; auto?: boolean; at?: number } = {}): Promise<VersionRecord | null> {
	const d = await db();
	const text = json(content);
	const all = (await d.getAllFromIndex('versions', 'fileId', fileId)).sort((a, b) => b.at - a.at);
	if (all[0] && json(all[0].content) === text && !opts.label) return null;
	// Strictly increasing per file, so the order of versions saved in the same millisecond is still defined.
	const at = Math.max(opts.at ?? Date.now(), (all[0]?.at ?? 0) + 1);
	const v: VersionRecord = { id: uid(), fileId, at, size: text.length, content: structuredClone(content), label: opts.label, auto: !!opts.auto };
	await d.put('versions', v);
	// Keep the newest MAX_AUTO automatic snapshots.
	const autos = [v, ...all].filter((x) => x.auto && !x.label);
	for (const old of autos.slice(MAX_AUTO)) await d.delete('versions', old.id);
	return v;
}

/** Automatic snapshot: when the file has no version yet, or the last one is older than AUTO_EVERY and differs. */
export async function autoVersion(fileId: string, content: unknown, now = Date.now()): Promise<VersionRecord | null> {
	const d = await db();
	const all = (await d.getAllFromIndex('versions', 'fileId', fileId)).sort((a, b) => b.at - a.at);
	if (all[0] && now - all[0].at < AUTO_EVERY) return null;
	return saveVersion(fileId, content, { auto: true, at: now });
}

export async function renameVersion(id: string, label: string) {
	const d = await db();
	const v = await d.get('versions', id);
	if (v) await d.put('versions', { ...v, label: label.trim() || undefined });
}

export async function deleteVersions(fileId: string) {
	const d = await db();
	for (const k of await d.getAllKeysFromIndex('versions', 'fileId', fileId)) await d.delete('versions', k);
}

/** Every version's JSON of a file, concatenated (to keep the images they reference when pruning blobs). */
export async function versionsText(fileId: string): Promise<string> {
	const all = await (await db()).getAllFromIndex('versions', 'fileId', fileId);
	return all.map((v) => json(v.content)).join('\n');
}
