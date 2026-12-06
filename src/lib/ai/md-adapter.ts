// Assistant adapter for the Markdown editor: context = the source text + the selection; edit tools build a draft
// text (so later ops in the same turn see earlier ones) and are applied as one CodeMirror change when accepted.
import type { EditorView } from '@codemirror/view';
import type { Tool, ProposedOp } from './agent.ts';
import type { AiAdapter, PreviewItem } from './types.ts';
import { applyMdOp, mdBeforeText, minimalChange, type MdSel } from './md-ops.ts';
import { clip } from './prompt.ts';
import { countWords } from '../md/model.ts';
import { t } from '../i18n/index.svelte.ts';

export const MD_ACTIONS = ['export_md', 'export_html', 'export_docx', 'print', 'version_history', 'convert_to_document', 'toggle_outline', 'find_replace'] as const;
export type MdAction = (typeof MD_ACTIONS)[number];

const GUIDE = `Markdown editor (source on the left, rendered preview on the right; View: editor, split or preview). The file is plain Markdown text saved exactly as written (GitHub flavour: tables, task lists - [ ], strikethrough ~~, fenced code with a language for highlighting, raw HTML is shown sanitized). Toolbar: bold (Ctrl+B), italic (Ctrl+I), strikethrough, inline code, headings 1-3, bulleted / numbered / task lists, quote, code block, link (Ctrl+K), image (also paste or drop pictures), table, horizontal line. File menu: save to disk (Ctrl+S writes back to the .md it came from), version history, export as .md (a .zip with images/ when it has pictures), web page (.html), Word (.docx), print / PDF, convert to document. Outline panel, find & replace (Ctrl+F / Ctrl+H). Saved automatically in the browser.
Editing rules:
- Write Markdown that matches the file's existing style (heading style, list markers, line breaks). Images in this file look like ![alt](mai-blob:<id>): keep those references untouched.
- To change the selected text use replace_selection (only when there is a selection). To add text use insert_markdown with a position. To change words anywhere use replace_text. To rewrite or delete a whole section use replace_section with its heading.
- Keep the user's language and style unless asked otherwise. Make the smallest change that does what was asked.`;

const decl = (name: string, description: string, properties: Record<string, unknown> = {}, required: string[] = []) =>
	({ name, description, parameters: { type: 'object', properties, required } }) as Tool['decl'];

export function mdAdapter(o: { view: () => EditorView | null; actions: Record<MdAction, () => void> }): AiAdapter {
	let draft: string | null = null;
	let sel: MdSel | null = null;
	let cursor = 0;

	const view = () => {
		const v = o.view();
		if (!v) throw new Error('Editor not ready');
		return v;
	};
	function capture(): MdSel | null {
		const v = o.view();
		if (!v) return null;
		const { from, to } = v.state.selection.main;
		return { from, to, text: v.state.sliceDoc(from, to) };
	}
	const mdTool = (name: string, description: string, properties: Record<string, unknown>, required: string[], summary: (a: Record<string, unknown>) => string): Tool => ({
		decl: decl(name, description, properties, required),
		kind: 'edit',
		run: (args) => {
			draft = applyMdOp(draft ?? view().state.doc.toString(), { name, args }, sel, cursor);
			return { summary: summary(args), extra: { _sel: sel, _cursor: cursor } };
		}
	});
	const md = { type: 'string', description: 'Markdown content' };
	const where = { type: 'string', enum: ['cursor', 'start', 'end', 'after_selection', 'before_heading', 'section_start', 'section_end'], description: 'Where to insert. *_heading/section_* need `heading`.' };

	const tools: Tool[] = [
		{
			decl: decl('get_document', 'Returns the Markdown text, including edits already proposed in this turn.'),
			kind: 'read',
			run: () => clip(draft ?? view().state.doc.toString()).text
		},
		mdTool('replace_selection', 'Replaces the selected text with new content.', { markdown: md }, ['markdown'], () => t().ai.ops.replaceSelection),
		mdTool('insert_markdown', 'Inserts new content at a position.', { markdown: md, position: where, heading: { type: 'string', description: 'Heading text for heading/section positions' } }, ['markdown', 'position'], (a) => `${t().ai.ops.insert} ${t().ai.positions[(a.position as 'end') ?? 'cursor'] ?? ''}${a.heading ? ` «${String(a.heading)}»` : ''}`),
		mdTool('replace_text', 'Replaces literal text found in the file.', { find: { type: 'string' }, replace: { type: 'string' }, all: { type: 'boolean', description: 'Every occurrence (default: first only)' }, match_case: { type: 'boolean' } }, ['find', 'replace'], (a) => `${t().ai.ops.replaceText}: «${String(a.find)}» → «${String(a.replace)}»${a.all ? ' (×)' : ''}`),
		mdTool('replace_section', 'Replaces the body of the section under a heading (until the next heading of the same or higher level). Empty markdown deletes the body.', { heading: { type: 'string' }, markdown: md }, ['heading', 'markdown'], (a) => `${t().ai.ops.replaceSection} «${String(a.heading)}»`),
		{
			decl: decl('run_action', 'Runs an app command for the user (after they accept): export, print, version history, convert to a document, outline, find & replace.', { action: { type: 'string', enum: [...MD_ACTIONS] } }, ['action']),
			kind: 'edit',
			run: (a) => {
				if (!MD_ACTIONS.includes(a.action as MdAction)) throw new Error('Unknown action');
				return `${t().ai.ops.action}: ${String(a.action)}`;
			}
		}
	];

	return {
		kind: 'md',
		guide: () => GUIDE,
		begin: () => {
			draft = null;
			sel = capture();
			cursor = o.view()?.state.selection.main.head ?? 0;
		},
		context: () => {
			const v = o.view();
			if (!v) return '(editor not ready)';
			const s = capture();
			const parts = [`Markdown file:\n"""\n${clip(v.state.doc.toString()).text}\n"""`];
			parts.push(s && s.to > s.from ? `Selected text:\n"""\n${clip(s.text, 20000).text}\n"""` : 'Nothing is selected (the cursor is where insert_markdown position "cursor" goes).');
			return parts.join('\n\n');
		},
		tools,
		preview: (ops: ProposedOp[]): PreviewItem[] => {
			const text = o.view()?.state.doc.toString() ?? '';
			return ops.map((op) => {
				const s = (op.args._sel as MdSel | null) ?? null;
				const after = op.name === 'replace_text' ? String(op.args.replace ?? '') : op.name === 'run_action' ? '' : String(op.args.markdown ?? '');
				return { title: op.summary, before: mdBeforeText(text, op, s) || undefined, after: after || undefined };
			});
		},
		apply: (ops) => {
			const v = o.view();
			if (!v) return 'editor not ready';
			const edits = ops.filter((x) => x.name !== 'run_action');
			if (edits.length) {
				const before = v.state.doc.toString();
				let next = before;
				try {
					for (const op of edits) next = applyMdOp(next, op, (op.args._sel as MdSel | null) ?? null, Number(op.args._cursor ?? next.length));
				} catch (err) {
					return (err as Error).message;
				}
				const ch = minimalChange(before, next);
				v.dispatch({ changes: ch, selection: { anchor: ch.from + ch.insert.length }, scrollIntoView: true, userEvent: 'input.assistant' });
			}
			for (const op of ops.filter((x) => x.name === 'run_action')) o.actions[op.args.action as MdAction]?.();
			return null;
		},
		quick: () => Object.entries(t().ai.quickDoc).map(([id, [label, prompt]]) => ({ id, label, prompt, needsSelection: ['improve', 'formal', 'shorter', 'longer', 'fix', 'translate'].includes(id) })),
		selection: () => {
			const s = capture();
			if (!s || s.to <= s.from) return '';
			return `«${s.text.slice(0, 40)}${s.text.length > 40 ? '…' : ''}» (${t().doc.words(countWords(s.text).words)})`;
		}
	};
}
