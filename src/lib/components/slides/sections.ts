// Section actions shared by the slide strip and the slide sorter (name prompts go through the in-app dialog).
import { promptDialog } from '../../client/dialogs.svelte.ts';
import { t } from '../../i18n/index.svelte.ts';
import type { Deck } from '../../slides/deck.svelte.ts';

export const sectionLabel = (name: string | null) => (name === null ? '' : name || t().slides.untitledSection);

/** Starts a section at slide `i` (asks for its name). */
export async function addSection(deck: Deck, i: number) {
	const name = await promptDialog(t().slides.sectionName, t().slides.untitledSection, { confirm: t().slides.addSection });
	if (name !== null) deck.setSection(i, name.trim() || t().slides.untitledSection);
}

export async function renameSection(deck: Deck, i: number) {
	const cur = deck.content.slides[i]?.section;
	if (cur === undefined) return;
	const name = await promptDialog(t().slides.sectionName, cur);
	if (name !== null) deck.setSection(i, name.trim() || t().slides.untitledSection);
}

/** Removes the section break at slide `i`: its slides join the previous section. */
export function removeSection(deck: Deck, i: number) {
	deck.setSection(i, undefined);
}
