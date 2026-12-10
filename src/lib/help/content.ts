// Help content per section (decided 2026-12-06): topics of short "how to" tasks + a last "shortcuts" topic, shown as
// an accordion (topics decided 2026-12-10). One source for the in-editor help panel (HelpPanel.svelte) and the /help
// page (both through HelpTopics.svelte). Texts live in the i18n dictionaries (help.topics.*); key combos here.
// When menus or shortcuts change, update this and the dictionaries.
import type { Dict } from '../i18n/en.ts';

export type HelpSection = 'general' | 'library' | 'docs' | 'sheets' | 'slides' | 'pdf' | 'md';
export const HELP_SECTIONS: HelpSection[] = ['general', 'library', 'docs', 'sheets', 'slides', 'pdf', 'md'];

export type HelpRow = { keys: string; text: string };
export type HelpTask = { title: string; how: string };
/** id = position in the section ('0', '1'…) or 'keys' for the shortcuts; remembered as the open topic. */
export type HelpTopic = { id: string; title: string; tasks: HelpTask[]; shortcuts: HelpRow[] };
export type HelpContent = { title: string; intro?: string; topics: HelpTopic[] };

/** Every task / shortcut of a section, in topic order. */
export const allTasks = (c: HelpContent) => c.topics.flatMap((t) => t.tasks);
export const allShortcuts = (c: HelpContent) => c.topics.flatMap((t) => t.shortcuts);

/** "⌘" on Apple keyboards, else "Ctrl". */
export const modKey = () => (typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘' : 'Ctrl');

/** Ctrl+/ (⌘+/ on Mac) opens or closes the help panel. By key, not code: on Spanish layouts the "Slash" key is "-" (zoom out). */
export const isHelpKey = (e: KeyboardEvent) => (e.ctrlKey || e.metaKey) && !e.altKey && e.key === '/';

const rows = (list: [string, string][]): HelpRow[] => list.map(([keys, text]) => ({ keys, text }));
const tasks = (list: [string, string][]): HelpTask[] => list.map(([title, how]) => ({ title, how }));
type Section = { title: string; intro?: string; tasks: { title: string; tasks: [string, string][] }[]; shortcuts: HelpRow[] };
/** Dictionary topics + the shortcuts as the last topic. */
const withTopics = (d: Dict, s: Section): HelpContent => ({
	title: s.title,
	intro: s.intro,
	topics: [...s.tasks.map((t, i) => ({ id: String(i), title: t.title, tasks: tasks(t.tasks), shortcuts: [] })), { id: 'keys', title: d.help.shortcuts, tasks: [], shortcuts: s.shortcuts }]
});

export function helpContent(d: Dict, section: HelpSection, mod = 'Ctrl'): HelpContent {
	return withTopics(d, sectionContent(d, section, mod));
}

function sectionContent(d: Dict, section: HelpSection, mod: string): Section {
	const h = d.help;
	const k = h.keys;
	const open = `${mod}+/`;
	switch (section) {
		case 'general':
			return {
				title: h.general,
				intro: h.storageText,
				tasks: h.topics.general,
				shortcuts: rows([
					[`${mod}+S`, k.save],
					[`${mod}+F / ${mod}+H`, k.find],
					[`${mod}+P`, k.print],
					[`${mod}+Z / ${mod}+Y`, k.undoRedo],
					[open, k.openHelp]
				])
			};
		case 'library':
			return {
				title: h.library,
				tasks: h.topics.library,
				shortcuts: rows([
					['Enter / Space / ← ↑ → ↓', k.libOpen],
					[`${mod}+A`, k.libSelectAll],
					[d.library.keyDelete, k.libTrash],
					[`Shift+${d.library.keyDelete}`, k.libDeleteForever],
					[`${mod}+C / ${mod}+X → ${mod}+V`, k.libCopy],
					['F2', k.libRename],
					['Alt+A / Shift+F10', k.libMenu],
					['Backspace', k.libUp],
					['Esc', k.libEsc]
				])
			};
		case 'docs':
			return {
				title: h.docs,
				tasks: h.topics.docs,
				shortcuts: rows([
					[open, k.openHelp],
					[`${mod}+S`, k.save],
					[`${mod}+Z / ${mod}+Y`, k.undoRedo],
					[`${mod}+F / ${mod}+H`, k.find],
					[`${mod}+P`, k.print],
					[`${mod}+B / I / U`, k.bold],
					[`${mod}+Alt+1–3 / ${mod}+Alt+0`, k.heading],
					[`${mod}+Shift+8 / 7`, k.lists],
					['Tab / Shift+Tab', k.indent],
					[`${mod}+. / ${mod}+,`, k.superSub],
					[`${mod}+Alt+F`, k.footnote],
					[`${mod}+${h.rightClick} / Shift+F10`, k.nativeMenu]
				])
			};
		case 'sheets':
			return {
				title: h.sheets,
				intro: h.formulasText,
				tasks: h.topics.sheets,
				shortcuts: rows([
					[open, k.openHelp],
					['← ↑ → ↓', k.move],
					[`${mod}+←↑→↓`, k.jump],
					['Shift+←↑→↓', k.select],
					['F2 / Enter', k.edit],
					['F4', k.absRef],
					['Enter / Tab', k.commit],
					['Esc', k.cancel],
					['Delete / Backspace', k.clear],
					[`${mod}+C / X / V`, k.copy],
					[`${mod}+Shift+V`, k.pasteValues],
					[`${mod}+Z / ${mod}+Y`, k.undoRedo],
					[`${mod}+F / ${mod}+H`, k.findSheet],
					[`${mod}+P`, k.printSheet],
					[`${mod} + / ${mod} - / ${mod}+0`, k.zoomSheet],
					['Space / Alt+↓', k.validationKeys],
					[`${mod}+A`, k.selectAll],
					[`${mod}+Alt+O`, k.objects],
					['← ↑ → ↓ / Delete / Enter', k.objectMove],
					[`${mod}+B / I / U`, k.bold],
					['Tab / Enter', k.autocomplete],
					['F1', k.formulaHelp],
					['Alt+Enter', k.newLine],
					[`${mod}+Enter`, k.fillSelection],
					[`${mod}+D / ${mod}+R`, k.fillDownRight],
					[`${mod}+; / ${mod}+Shift+;`, k.insertDate],
					['Shift+Space / Ctrl+Space', k.selectRowCol],
					[`${mod}+Shift+E / L / R`, k.alignKeys],
					[`${mod}+Shift+1–6`, k.numFmtKeys],
					[`${mod}+\\`, k.clearFormat],
					[`${mod}+\``, k.showFormulas]
				])
			};
		case 'slides':
			return {
				title: h.slides,
				tasks: h.topics.slides,
				shortcuts: rows(SLIDES_KEYS(mod).map(([keys, key]) => [keys, k[key]]))
			};
		case 'pdf':
			return {
				title: h.pdf,
				tasks: h.topics.pdf,
				shortcuts: rows(PDF_KEYS(mod).map(([keys, key]) => [keys, k[key]]))
			};
		case 'md':
			return {
				title: h.md,
				intro: h.mdIntro,
				tasks: h.topics.md,
				shortcuts: rows(MD_KEYS(mod).map(([keys, key]) => [keys, k[key]]))
			};
	}
}

type KeyText = keyof Dict['help']['keys'];

const SLIDES_KEYS = (mod: string): [string, KeyText][] => [
	[`${mod}+/`, 'openHelp'],
	[`${mod}+Z / ${mod}+Y`, 'undoRedo'],
	[`${mod}+F / ${mod}+H`, 'findSlides'],
	[`${mod}+C / X / V`, 'copySlides'],
	[`${mod}+D`, 'duplicate'],
	['Delete / Backspace', 'deleteElement'],
	['← ↑ → ↓', 'nudge'],
	['PgUp / PgDn', 'pageSlides'],
	['Enter', 'editText'],
	['Esc', 'escSlides'],
	[`${mod}+A`, 'selectAllSlide'],
	[`${mod}+G / ${mod}+Shift+G`, 'group'],
	['Shift', 'shiftDrag'],
	['Alt', 'altDrag'],
	['F5 / Shift+F5', 'present'],
	['→ / Space / ← / Esc', 'presentKeys']
];

const PDF_KEYS = (mod: string): [string, KeyText][] => [
	[`${mod}+/`, 'openHelp'],
	[`${mod}+F`, 'findPdf'],
	[`${mod}+P`, 'printPdf'],
	[`${mod} + / ${mod} - / ${mod}+0`, 'zoomPdf'],
	[`${mod}+Z / ${mod}+Y`, 'undoRedo'],
	['Delete / Backspace', 'deleteAnnot'],
	['← → / PgUp PgDn', 'pagePdf'],
	['Home / End', 'firstLastPdf'],
	['Esc', 'escPdf'],
	['F11', 'fullscreenPdf'],
	[`Esc / ${mod}+Enter`, 'textBoxKeys']
];

const MD_KEYS = (mod: string): [string, KeyText][] => [
	[`${mod}+/`, 'openHelp'],
	[`${mod}+S`, 'saveMd'],
	[`${mod}+Z / ${mod}+Y`, 'undoRedo'],
	[`${mod}+F / ${mod}+H`, 'find'],
	[`${mod}+P`, 'print'],
	[`${mod}+B / ${mod}+I`, 'boldItalicMd'],
	[`${mod}+Shift+X`, 'strikeMd'],
	[`${mod}+E`, 'codeMd'],
	[`${mod}+K`, 'linkMd'],
	['Enter', 'listMd'],
	['Tab / Shift+Tab', 'indentMd']
];

const fold = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/** Keeps the rows and tasks that contain every word of the query (accents and case ignored); a topic whose title
 * matches keeps all its entries; topics left empty are dropped. */
export function filterHelp(c: HelpContent, query: string): HelpContent {
	const words = fold(query).split(/\s+/).filter(Boolean);
	if (!words.length) return c;
	const hit = (...parts: string[]) => {
		const text = fold(parts.join(' '));
		return words.every((w) => text.includes(w));
	};
	const topics = c.topics
		.map((t) => (hit(t.title) ? t : { ...t, tasks: t.tasks.filter((x) => hit(x.title, x.how)), shortcuts: t.shortcuts.filter((r) => hit(r.keys, r.text)) }))
		.filter((t) => t.tasks.length || t.shortcuts.length);
	return { ...c, topics };
}

/** Topic to open: the remembered one if the section still has it (null = the user closed them all), else the first. */
export function openTopic(c: HelpContent, remembered: string | null | undefined): string | null {
	if (remembered === null) return null;
	if (remembered && c.topics.some((t) => t.id === remembered)) return remembered;
	return c.topics[0]?.id ?? null;
}

const OPEN_KEY = 'mai.helpOpen';

/** Last open topic per section (localStorage 'mai.helpOpen' = { section: topic id }; null = all closed). */
export function readOpen(section: HelpSection): string | null | undefined {
	try {
		return (JSON.parse(localStorage.getItem(OPEN_KEY) ?? '{}') as Record<string, string | null>)[section];
	} catch {
		return undefined;
	}
}

export function saveOpen(section: HelpSection, id: string | null) {
	try {
		const all = JSON.parse(localStorage.getItem(OPEN_KEY) ?? '{}') as Record<string, string | null>;
		all[section] = id;
		localStorage.setItem(OPEN_KEY, JSON.stringify(all));
	} catch {
		/* private mode */
	}
}
