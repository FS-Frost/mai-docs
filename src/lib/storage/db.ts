// IndexedDB "mai-docs": the local library. One record per file in `files` (metadata) and `contents` (JSON),
// document images in `blobs`, File System Access handles in `handles` (Chromium only), library folders in `folders` (v2).
import { openDB, type DBSchema, type IDBPDatabase } from 'idb';

export type Kind = 'doc' | 'sheet' | 'slides' | 'pdf' | 'md';

export type FileMeta = {
	id: string;
	kind: Kind;
	title: string;
	createdAt: number;
	updatedAt: number;
	/** Approximate size in bytes (JSON content + images). */
	size: number;
	trashedAt?: number;
	/** Where it came from, when opened from disk. */
	origin?: { name: string; type: string };
	/** Containing folder; absent = library root. */
	folderId?: string;
};

export type Folder = { id: string; name: string; parentId?: string; createdAt: number; updatedAt: number; trashedAt?: number };

/** Snapshot of a file's content (version history). `auto` = taken automatically; `label` = named by the user. */
export type VersionRecord = { id: string; fileId: string; at: number; size: number; content: unknown; label?: string; auto: boolean };

export type BlobRecord = { id: string; docId: string; blob: Blob; type: string };
/** Assistant conversation (v4); shape in ai/chats.ts. */
export type AiChatRecord = { id: string; fileId: string; updatedAt: number; [k: string]: unknown };
export type HandleRecord = { id: string; handle: FileSystemFileHandle; name: string };

interface Schema extends DBSchema {
	files: { key: string; value: FileMeta; indexes: { updatedAt: number } };
	contents: { key: string; value: unknown };
	blobs: { key: string; value: BlobRecord; indexes: { docId: string } };
	handles: { key: string; value: HandleRecord };
	folders: { key: string; value: Folder };
	versions: { key: string; value: VersionRecord; indexes: { fileId: string } };
	aiChats: { key: string; value: AiChatRecord; indexes: { fileId: string } };
}

export type DB = IDBPDatabase<Schema>;

export const DB_NAME = 'mai-docs';

let dbp: Promise<DB> | undefined;
let stopped = false;

/** While the app data is being deleted (`storage/reset.ts`): never reopen the database in this tab. */
export function stopDb() {
	stopped = true;
}

/** Tests only: Bun shares modules between test files, so a reset test must turn the database back on. */
export function resumeDb() {
	stopped = false;
}

/** Closes this tab's connection so the database can be deleted. */
export async function closeDb() {
	const p = dbp;
	dbp = undefined;
	try {
		(await p)?.close();
	} catch {
		/* never opened */
	}
}

export function db(): Promise<DB> {
	if (stopped) return Promise.reject(new Error('Mai Docs data is being deleted'));
	return (dbp ??= openDB<Schema>(DB_NAME, 4, {
		upgrade(d, old) {
			// Additive versions: v1 = files/contents/blobs/handles, v2 = folders, v3 = versions, v4 = aiChats.
			if (old < 2) d.createObjectStore('folders', { keyPath: 'id' });
			if (old < 3) d.createObjectStore('versions', { keyPath: 'id' }).createIndex('fileId', 'fileId');
			if (old < 4) d.createObjectStore('aiChats', { keyPath: 'id' }).createIndex('fileId', 'fileId');
			if (old >= 1) return;
			const files = d.createObjectStore('files', { keyPath: 'id' });
			files.createIndex('updatedAt', 'updatedAt');
			d.createObjectStore('contents');
			const blobs = d.createObjectStore('blobs', { keyPath: 'id' });
			blobs.createIndex('docId', 'docId');
			d.createObjectStore('handles', { keyPath: 'id' });
		},
		blocking() {
			// A newer version was opened in another tab: let it upgrade.
			void dbp?.then((x) => x.close());
			dbp = undefined;
		}
	}));
}

export const uid = () => crypto.randomUUID();
