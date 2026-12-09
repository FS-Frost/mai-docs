// Editor adapters: what the assistant can see and do in each editor.
import type { Tool, ProposedOp } from './agent.ts';
import type { Slide, SlidesContent } from '../slides/model.ts';
import type { RefItem } from './chat-refs.ts';

export type PreviewItem = {
	title: string;
	/** Text before / after (shown struck / highlighted). */
	before?: string;
	after?: string;
	/** Changed cells: address, shown before, typed after. */
	cells?: { addr: string; before: string; after: string }[];
	/** Slides as they would look (drawn with SlideView). */
	slides?: { content: SlidesContent; slides: Slide[] };
};

export type QuickAction = { id: string; label: string; prompt: string; needsSelection?: boolean };

export type AiAdapter = {
	kind: 'doc' | 'sheet' | 'slides' | 'md';
	/** Editor-specific instructions (how this editor works, which tools to use). */
	guide: () => string;
	/** Current file as text for the model (already truncated), including the selection. */
	context: () => string;
	tools: Tool[];
	/** Called at the start of each turn (e.g. reset a draft that edit tools build on). */
	begin?: () => void;
	preview: (ops: ProposedOp[]) => PreviewItem[];
	/** Applies accepted ops as one undo step. Returns an error message, or null. */
	apply: (ops: ProposedOp[]) => string | null;
	quick: () => QuickAction[];
	/** Short description of the selection for the composer ("3 párrafos seleccionados"), or ''. */
	selection: () => string;
	/** Cell references in the chat (sheets): "@" suggestions, references drawn on the grid, picking on the grid. */
	refs?: {
		/** Candidates for "@": current selection, sheets, column headers. */
		items: () => RefItem[];
		/** The composer text, so the grid outlines the references written in it. */
		mark: (text: string) => void;
		/** While set, a click / drag on the grid reports the reference instead of selecting (done = pointer released). */
		pick: (onref: ((ref: string, done: boolean) => void) | null) => void;
	};
};
