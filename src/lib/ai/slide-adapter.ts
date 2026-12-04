// Assistant adapter for presentations: context = deck outline + selection; edit ops are pure (slide-ops.ts),
// validated on a draft during the turn and replayed on the current deck when accepted (one commit).
import type { Tool, ProposedOp } from './agent.ts';
import type { AiAdapter, PreviewItem } from './types.ts';
import { applySlideOp, changedSlides, deckOutline, replay, type SlideOp } from './slide-ops.ts';
import { clip } from './prompt.ts';
import { LAYOUTS, textOf, type SlidesContent } from '../slides/model.ts';
import type { Deck } from '../slides/deck.svelte.ts';
import { t } from '../i18n/index.svelte.ts';

export const SLIDE_ACTIONS = ['export_pptx', 'export_pdf', 'present', 'find_replace', 'version_history', 'theme', 'motion_panel', 'slide_sorter'] as const;
export type SlideAction = (typeof SLIDE_ACTIONS)[number];

const GUIDE = `Presentation editor (like Google Slides). Menus: File (version history, export .pptx, PDF, PNG of the current/all slides, speaker notes .txt, present F5, presenter view), View (slide sorter, ruler, grid, guides), toolbar (new slide with layout, layout, text box, shapes, lines and connectors, image, table, chart, video/audio, icons, theme, motion = transitions and animations, arrange, group Ctrl+G). Slide strip on the left (drag to reorder, right click for sections). Speaker notes under the slide. Find & replace Ctrl+F/Ctrl+H.
Rules for tools:
- Slide numbers are 1-based and refer to the deck after the edits already proposed in this turn.
- New slides use the theme automatically. Layouts: ${LAYOUTS.join(', ')}. Fill title/subtitle/body/body2 with plain text; lines starting with "- " become bullets. Keep slide text short (≤ 6 bullets, ≤ 12 words each); put detail in notes.
- set_text targets a text box by its id (from the outline) or by placeholder role.`;

const decl = (name: string, description: string, properties: Record<string, unknown> = {}, required: string[] = []) =>
	({ name, description, parameters: { type: 'object', properties, required } }) as Tool['decl'];

export function slideAdapter(o: { deck: () => Deck | null; actions: Record<SlideAction, () => void> }): AiAdapter {
	let draft: SlidesContent | null = null;
	const d = () => {
		const x = o.deck();
		if (!x) throw new Error('Deck not ready');
		return x;
	};
	// JSON clone: works on reactive proxies (structuredClone does not), and this is a plain .ts module (no runes).
	const snapshot = (deck: Deck) => JSON.parse(JSON.stringify(deck.content)) as SlidesContent;

	const edit = (name: string, description: string, properties: Record<string, unknown>, required: string[], summary: (a: Record<string, unknown>) => string): Tool => ({
		decl: decl(name, description, properties, required),
		kind: 'edit',
		run: (args) => {
			const deck = d();
			draft = applySlideOp(draft ?? snapshot(deck), { name, args }, deck.current);
			return { summary: summary(args), extra: { _current: deck.current } };
		}
	});
	const slideItem = {
		type: 'object',
		properties: {
			layout: { type: 'string', enum: [...LAYOUTS] },
			title: { type: 'string' },
			subtitle: { type: 'string' },
			body: { type: 'string', description: 'Text; lines starting with "- " become bullets' },
			body2: { type: 'string', description: 'Second column (twoCol layout)' },
			notes: { type: 'string', description: 'Speaker notes' }
		}
	};

	const tools: Tool[] = [
		{
			decl: decl('get_deck', 'Returns the outline of the deck including edits already proposed in this turn.'),
			kind: 'read',
			run: () => {
				const deck = d();
				return clip(deckOutline(draft ?? deck.content, deck.current)).text;
			}
		},
		edit('add_slides', 'Adds new slides after slide `after` (0 = at the beginning; default: after the current slide).', { after: { type: 'integer' }, slides: { type: 'array', items: slideItem } }, ['slides'], (a) => `${t().ai.ops.addSlides} (${Array.isArray(a.slides) ? a.slides.length : 0})`),
		edit('set_text', 'Replaces the text of a text box on a slide.', { slide: { type: 'integer' }, element: { type: 'string', description: 'Element id, or title/subtitle/body/body2' }, text: { type: 'string' } }, ['slide', 'element', 'text'], (a) => `${t().ai.ops.setText}: ${t().slides.slideLabel(Number(a.slide))} (${String(a.element)})`),
		edit('set_notes', 'Replaces the speaker notes of a slide.', { slide: { type: 'integer' }, notes: { type: 'string' } }, ['slide', 'notes'], (a) => `${t().ai.ops.notes}: ${t().slides.slideLabel(Number(a.slide))}`),
		edit('delete_slides', 'Deletes slides.', { slides: { type: 'array', items: { type: 'integer' } } }, ['slides'], (a) => `${t().ai.ops.deleteSlides}: ${(Array.isArray(a.slides) ? a.slides : [a.slides]).join(', ')}`),
		edit('move_slide', 'Moves a slide to another position.', { from: { type: 'integer' }, to: { type: 'integer' } }, ['from', 'to'], (a) => `${t().ai.ops.moveSlide}: ${String(a.from)} → ${String(a.to)}`),
		edit('set_layout', 'Changes the layout of a slide, keeping its texts.', { slide: { type: 'integer' }, layout: { type: 'string', enum: [...LAYOUTS] } }, ['slide', 'layout'], (a) => `${t().slides.layout}: ${t().slides.slideLabel(Number(a.slide))} → ${t().slides.layouts[a.layout as 'title'] ?? String(a.layout)}`),
		{
			decl: decl('run_action', 'Runs an app command for the user (after they accept).', { action: { type: 'string', enum: [...SLIDE_ACTIONS] } }, ['action']),
			kind: 'edit',
			run: (a) => {
				if (!SLIDE_ACTIONS.includes(a.action as SlideAction)) throw new Error('Unknown action');
				return `${t().ai.ops.action}: ${String(a.action)}`;
			}
		}
	];
	const slideOps = (ops: ProposedOp[]): SlideOp[] => ops.filter((x) => x.name !== 'run_action');

	return {
		kind: 'slides',
		guide: () => GUIDE,
		begin: () => {
			draft = null;
		},
		context: () => {
			const deck = o.deck();
			if (!deck) return '(deck not ready)';
			const sel = deck.selected.filter((e) => e.kind === 'shape').map((e) => `[id=${e.id}] ${e.kind === 'shape' ? textOf(e.text).slice(0, 300) : ''}`);
			return [`Theme: ${deck.content.theme.name} · size ${deck.content.size.w}×${deck.content.size.h} · ${deck.content.slides.length} slides`, clip(deckOutline(deck.content, deck.current)).text, sel.length ? `Selected on the current slide:\n${sel.join('\n')}` : 'Nothing selected on the current slide.'].join('\n\n');
		},
		tools,
		preview: (ops: ProposedOp[]): PreviewItem[] => {
			const deck = o.deck();
			const items: PreviewItem[] = ops.map((op) => ({ title: op.summary, after: op.name === 'set_notes' ? String(op.args.notes ?? '') : op.name === 'set_text' ? String(op.args.text ?? '') : undefined }));
			if (!deck) return items;
			try {
				const before = snapshot(deck);
				const after = replay(before, slideOps(ops), Number(ops[0]?.args._current ?? deck.current));
				const changed = changedSlides(before, after).slice(0, 8);
				if (changed.length) items.push({ title: '', slides: { content: after, slides: changed } });
			} catch {
				/* shown as stale on accept */
			}
			return items;
		},
		apply: (ops) => {
			const deck = o.deck();
			if (!deck) return 'deck not ready';
			const list = slideOps(ops);
			if (list.length) {
				try {
					const next = replay(snapshot(deck), list, Number(ops[0]?.args._current ?? deck.current));
					deck.stopEditing();
					deck.commit(next);
					deck.go(Math.min(deck.current, next.slides.length - 1));
				} catch (e) {
					return (e as Error).message;
				}
			}
			for (const op of ops.filter((x) => x.name === 'run_action')) o.actions[op.args.action as SlideAction]?.();
			return null;
		},
		quick: () => Object.entries(t().ai.quickSlides).map(([id, [label, prompt]]) => ({ id, label, prompt, needsSelection: id === 'rewrite' })),
		selection: () => {
			const deck = o.deck();
			if (!deck) return '';
			const n = deck.selection.length;
			return `${t().slides.slideLabel(deck.current + 1)}${n ? ` · ${n}` : ''}`;
		}
	};
}
