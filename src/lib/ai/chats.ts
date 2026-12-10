// Assistant conversations per file (IndexedDB v4 store `aiChats`, index `fileId`). Not in backups nor versions;
// deleted with the file. The newest MAX_CHATS per file are kept.
import { db, uid, type AiChatRecord } from '../storage/db.ts';
import type { Content, Usage } from './gemini.ts';
import type { AskSpec, ProposedOp } from './agent.ts';
import type { ChatImage } from './images.ts';

export const MAX_CHATS = 20;

export type ChatMsg = {
	role: 'user' | 'model';
	text: string;
	ops?: ProposedOp[];
	/** Proposal state; 'stale' = could not be applied any more. */
	status?: 'pending' | 'accepted' | 'rejected' | 'stale';
	usage?: Usage;
	error?: string;
	/** The model was told how the proposal was decided. */
	noted?: boolean;
	/** Clarifying question with options (ask_user); `answer` set when the user replied. */
	ask?: AskSpec;
	/** Images the user attached (user messages). */
	images?: ChatImage[];
	at: number;
};

export type Chat = { id: string; fileId: string; title: string; createdAt: number; updatedAt: number; messages: ChatMsg[]; contents: Content[] };

export const newChat = (fileId: string): Chat => ({ id: uid(), fileId, title: '', createdAt: Date.now(), updatedAt: Date.now(), messages: [], contents: [] });

/** Conversations of a file, newest first. */
export async function listChats(fileId: string): Promise<Chat[]> {
	const all = await (await db()).getAllFromIndex('aiChats', 'fileId', fileId);
	return (all as unknown as Chat[]).sort((a, b) => b.updatedAt - a.updatedAt);
}

export async function saveChat(c: Chat) {
	const d = await db();
	await d.put('aiChats', structuredClone(c) as unknown as AiChatRecord);
	const all = (await d.getAllFromIndex('aiChats', 'fileId', c.fileId)).sort((a, b) => b.updatedAt - a.updatedAt);
	for (const old of all.slice(MAX_CHATS)) await d.delete('aiChats', old.id);
}

export async function deleteChat(id: string) {
	await (await db()).delete('aiChats', id);
}

export async function deleteChats(fileId: string) {
	const d = await db();
	const keys = await d.getAllKeysFromIndex('aiChats', 'fileId', fileId);
	const tx = d.transaction('aiChats', 'readwrite');
	await Promise.all([...keys.map((k) => tx.store.delete(k)), tx.done]);
}

export async function deleteAllChats() {
	await (await db()).clear('aiChats');
}

/** Title from the first user message. */
export const titleOf = (text: string) => {
	const t = text.replace(/\s+/g, ' ').trim();
	return t.length > 60 ? `${t.slice(0, 57)}…` : t;
};
