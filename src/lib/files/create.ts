// New empty files.
import { newDocContent } from '../docs/model.ts';
import { i18n, t } from '../i18n/index.svelte.ts';
import { newWorkbook, toContent } from '../sheets/model.ts';
import { createFile } from '../storage/library.ts';
import type { Kind } from '../storage/db.ts';

export async function newDocument(folderId?: string) {
	return createFile('doc', t().library.untitledDoc, newDocContent(i18n.locale), { folderId });
}

export async function newSpreadsheet(folderId?: string) {
	return createFile('sheet', t().library.untitledSheet, toContent(newWorkbook(t().sheet.sheetName(1))), { folderId });
}

export async function newPresentation(folderId?: string) {
	const { newDeckContent } = await import('../slides/deck.svelte.ts');
	const { themeById } = await import('../slides/themes.ts');
	return createFile('slides', t().library.untitledSlides, newDeckContent(themeById('simple')), { folderId });
}

export async function newMarkdown(folderId?: string) {
	const { newMdContent } = await import('../md/model.ts');
	return createFile('md', t().library.untitledMd, newMdContent(), { folderId });
}

const ROUTE: Record<Kind, string> = { doc: '/docs/', sheet: '/sheets/', slides: '/slides/', pdf: '/pdf/', md: '/md/' };

/** App route of a library file. */
export const fileRoute = (kind: Kind, id: string) => `${ROUTE[kind]}${id}`;

/** New empty file, optionally inside a library folder. */
export const newOfKind = (kind: 'doc' | 'sheet' | 'slides' | 'md', folderId?: string) =>
	kind === 'doc' ? newDocument(folderId) : kind === 'sheet' ? newSpreadsheet(folderId) : kind === 'md' ? newMarkdown(folderId) : newPresentation(folderId);

/** New file from a template (files/templates.ts), named after it, optionally inside a library folder. */
export async function newFromTemplate(id: string, folderId?: string) {
	const { TEMPLATES } = await import('./templates.ts');
	const tpl = TEMPLATES.find((x) => x.id === id);
	if (!tpl) throw new Error(`template ${id}`);
	return createFile(tpl.kind, tpl.name(i18n.locale === 'es'), tpl.build(i18n.locale), { folderId });
}
