// Version history: snapshots, automatic interval, limits, deletion with the file, blobs kept for versions, summaries.
import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, test } from 'bun:test';
import { db } from '../src/lib/storage/db.ts';
import { createFile, deleteForever } from '../src/lib/storage/library.ts';
import { AUTO_EVERY, MAX_AUTO, autoVersion, getVersion, listVersions, renameVersion, saveVersion } from '../src/lib/storage/versions.ts';
import { pruneBlobs } from '../src/lib/storage/blobs.ts';
import { versionSummary } from '../src/lib/storage/version-summary.ts';

beforeEach(async () => {
	const d = await db();
	for (const s of ['files', 'contents', 'blobs', 'handles', 'folders', 'versions'] as const) await d.clear(s);
});

describe('versions', () => {
	test('identical content is not saved twice; named versions always are', async () => {
		expect(await saveVersion('f', { a: 1 })).not.toBeNull();
		expect(await saveVersion('f', { a: 1 })).toBeNull();
		expect(await saveVersion('f', { a: 1 }, { label: 'Entrega' })).not.toBeNull();
		expect((await listVersions('f')).map((v) => v.label ?? '-')).toEqual(['Entrega', '-']);
	});

	test('automatic snapshots respect the interval and the limit; named ones are kept', async () => {
		const t0 = 1_000_000;
		expect(await autoVersion('f', { n: 0 }, t0)).not.toBeNull();
		expect(await autoVersion('f', { n: 1 }, t0 + 1000)).toBeNull();
		await saveVersion('f', { keep: true }, { label: 'Importante', at: t0 + 2000 });
		for (let i = 1; i <= MAX_AUTO + 5; i++) await autoVersion('f', { n: i }, t0 + 2000 + i * AUTO_EVERY);
		const list = await listVersions('f');
		expect(list.filter((v) => v.auto).length).toBe(MAX_AUTO);
		expect(list.some((v) => v.label === 'Importante')).toBe(true);
		expect(list[0].at).toBeGreaterThan(list[list.length - 1].at);
	});

	test('rename, content round trip, deleted with the file', async () => {
		const meta = await createFile('doc', 'Doc', { v: 1, doc: { type: 'doc' } });
		const v = (await saveVersion(meta.id, { v: 1, doc: { type: 'doc', content: [{ type: 'paragraph' }] } }))!;
		await renameVersion(v.id, 'Borrador 1');
		expect((await getVersion(v.id))?.label).toBe('Borrador 1');
		await deleteForever(meta.id);
		expect(await listVersions(meta.id)).toEqual([]);
	});

	test('pruneBlobs keeps images that only a version still uses', async () => {
		const d = await db();
		await d.put('blobs', { id: 'img-old', docId: 'f', blob: new Blob(['x']), type: 'image/png' });
		await d.put('blobs', { id: 'img-gone', docId: 'f', blob: new Blob(['y']), type: 'image/png' });
		await saveVersion('f', { doc: { src: 'mai-blob:img-old' } });
		await pruneBlobs('f', { doc: {} });
		expect(await d.get('blobs', 'img-old')).toBeDefined();
		expect(await d.get('blobs', 'img-gone')).toBeUndefined();
	});
});

describe('summaries', () => {
	test('documents, workbooks and presentations', () => {
		const doc = { doc: { type: 'doc', content: [{ type: 'heading', content: [{ type: 'text', text: 'Informe' }] }, { type: 'paragraph', content: [{ type: 'text', text: 'Hola ' }, { type: 'text', text: 'mundo' }] }] } };
		expect(versionSummary('doc', doc)).toEqual(['Informe', 'Hola mundo']);
		const wb = { sheets: [{ name: 'Hoja1', cells: [['0:0', { v: 5 }], ['0:1', { f: 'A1*2', v: 10 }]] }] };
		expect(versionSummary('sheet', wb)).toEqual(['▸ Hoja1 (2)', '   0:0: 5', '   0:1: =A1*2']);
		const deck = { slides: [{ elements: [{ kind: 'shape', ph: 'title', text: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Portada' }] }] } }] }, { elements: [] }] };
		expect(versionSummary('slides', deck)).toEqual(['1. Portada', '2. —']);
	});
});
