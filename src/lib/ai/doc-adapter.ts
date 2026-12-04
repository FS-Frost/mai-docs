// Assistant adapter for the word processor: context = the document as Markdown + the selection; edit tools are
// validated on a draft transaction (so later ops in the same turn see earlier ones) and applied in one
// transaction when accepted.
import type { Editor } from '@tiptap/core';
import type { Transaction } from '@tiptap/pm/state';
import type { Tool, ProposedOp } from './agent.ts';
import type { AiAdapter, PreviewItem } from './types.ts';
import { applyDocOp, beforeText, type DocSel } from './doc-ops.ts';
import { clip } from './prompt.ts';
import { jsonToMarkdown } from '../docs/io/markdown.ts';
import { expandStructure } from '../docs/structure.ts';
import type { HeaderFooter, PageSetup } from '../docs/model.ts';
import { t } from '../i18n/index.svelte.ts';

export const DOC_ACTIONS = ['export_docx', 'export_markdown', 'print', 'version_history', 'page_setup', 'find_replace', 'toggle_outline'] as const;
export type DocAction = (typeof DOC_ACTIONS)[number];

const GUIDE = `Word processor (like Google Docs). Menus: File (version history, export as .docx/.md/.html/.txt, print/PDF, page setup, header & footer), Insert in the toolbar (image, table, chart from a sheet, table of contents, footnote Ctrl+Alt+F, special characters, horizontal line), text styles (Title, Subtitle, Heading 1-4, normal), bold/italic/underline (Ctrl+B/I/U), lists, alignment, line spacing, indent (Tab), copy format, find & replace (Ctrl+F / Ctrl+H), outline panel, reading mode, zoom. The document is saved automatically in the browser.
Editing rules:
- Content you write is Markdown: # to #### headings, **bold**, *italic*, - lists, 1. lists, pipe tables, > quotes. Do not use HTML.
- To change the selected text use replace_selection (only when there is a selection). To add text use insert_markdown with a position. To change words anywhere use replace_text. To rewrite or delete a whole section use replace_section with its heading.
- Keep the user's language and style unless asked otherwise. Make the smallest change that does what was asked.
- Header/footer text may contain {page} and {pages}.`;

const decl = (name: string, description: string, properties: Record<string, unknown> = {}, required: string[] = []) =>
	({ name, description, parameters: { type: 'object', properties, required } }) as Tool['decl'];

export function docAdapter(o: { editor: () => Editor | null; page: () => PageSetup | null; setPage: (p: PageSetup) => void; actions: Record<DocAction, () => void> }): AiAdapter {
	let draft: Transaction | null = null;
	let sel: DocSel | null = null;

	const ed = () => {
		const e = o.editor();
		if (!e) throw new Error('Editor not ready');
		return e;
	};
	function capture() {
		const e = o.editor();
		if (!e) return null;
		const { from, to } = e.state.selection;
		return { from, to, text: e.state.doc.textBetween(from, to, '\n', '￼') };
	}
	function markdown(e: Editor, json = e.getJSON()) {
		try {
			return jsonToMarkdown(expandStructure(json, { notes: t().doc.notesHeading }));
		} catch {
			return e.getText();
		}
	}
	const docTool = (name: string, description: string, properties: Record<string, unknown>, required: string[], summary: (a: Record<string, unknown>) => string): Tool => ({
		decl: decl(name, description, properties, required),
		kind: 'edit',
		run: (args) => {
			const e = ed();
			draft ??= e.state.tr;
			applyDocOp(draft, { name, args }, sel, e.schema);
			return { summary: summary(args), extra: { _sel: sel } };
		}
	});
	const md = { type: 'string', description: 'Markdown content' };
	const where = { type: 'string', enum: ['cursor', 'start', 'end', 'after_selection', 'before_heading', 'section_start', 'section_end'], description: 'Where to insert. *_heading/section_* need `heading`.' };

	const tools: Tool[] = [
		{
			decl: decl('get_document', 'Returns the document as Markdown, including edits already proposed in this turn.'),
			kind: 'read',
			run: () => {
				const e = ed();
				const doc = draft ? draft.doc.toJSON() : e.getJSON();
				return clip(markdown(e, doc)).text;
			}
		},
		docTool('replace_selection', 'Replaces the selected text with new content.', { markdown: md }, ['markdown'], () => t().ai.ops.replaceSelection),
		docTool('insert_markdown', 'Inserts new content at a position.', { markdown: md, position: where, heading: { type: 'string', description: 'Heading text for heading/section positions' } }, ['markdown', 'position'], (a) => `${t().ai.ops.insert} ${t().ai.positions[(a.position as 'end') ?? 'cursor'] ?? ''}${a.heading ? ` «${String(a.heading)}»` : ''}`),
		docTool('replace_text', 'Replaces literal text found in the document (within a paragraph).', { find: { type: 'string' }, replace: { type: 'string' }, all: { type: 'boolean', description: 'Every occurrence (default: first only)' }, match_case: { type: 'boolean' } }, ['find', 'replace'], (a) => `${t().ai.ops.replaceText}: «${String(a.find)}» → «${String(a.replace)}»${a.all ? ' (×)' : ''}`),
		docTool('replace_section', 'Replaces the body of the section under a heading (until the next heading of the same or higher level). Empty markdown deletes the body.', { heading: { type: 'string' }, markdown: md }, ['heading', 'markdown'], (a) => `${t().ai.ops.replaceSection} «${String(a.heading)}»`),
		docTool('insert_toc', 'Inserts a table of contents (built from the headings).', { position: { type: 'string', enum: ['start', 'cursor'] } }, [], () => t().doc.toc),
		docTool('format_selection', 'Formats the selected text: marks, paragraph style (heading 0 = normal text, 1-4) and alignment.', { bold: { type: 'boolean' }, italic: { type: 'boolean' }, underline: { type: 'boolean' }, strike: { type: 'boolean' }, heading: { type: 'integer' }, align: { type: 'string', enum: ['left', 'center', 'right', 'justify'] } }, [], (a) => `${t().ai.ops.format}: ${Object.entries(a).filter(([k]) => !k.startsWith('_')).map(([k, v]) => `${k}=${String(v)}`).join(', ')}`),
		{
			decl: decl('set_header_footer', 'Sets the page header and/or footer text (use {page} and {pages} for numbers) and alignment. Empty text removes it.', {
				header: { type: 'string' },
				footer: { type: 'string' },
				align: { type: 'string', enum: ['left', 'center', 'right'] },
				different_first: { type: 'boolean', description: 'No header/footer on the first page' }
			}),
			kind: 'edit',
			run: (a) => {
				if (a.header === undefined && a.footer === undefined && a.different_first === undefined) throw new Error('Nothing to set');
				return t().doc.headerFooter;
			}
		},
		{
			decl: decl('run_action', 'Runs an app command for the user (after they accept): export, print, open version history, page setup, find & replace, toggle the outline.', { action: { type: 'string', enum: [...DOC_ACTIONS] } }, ['action']),
			kind: 'edit',
			run: (a) => {
				if (!DOC_ACTIONS.includes(a.action as DocAction)) throw new Error('Unknown action');
				return `${t().ai.ops.action}: ${String(a.action)}`;
			}
		}
	];

	function hf(prev: HeaderFooter | undefined, text: unknown, align: unknown): HeaderFooter | undefined {
		if (text === undefined) return align && prev ? { ...prev, align: align as HeaderFooter['align'] } : prev;
		const s = String(text);
		return s.trim() ? { text: s, align: (align as HeaderFooter['align']) ?? prev?.align ?? 'center' } : undefined;
	}

	return {
		kind: 'doc',
		guide: () => GUIDE,
		begin: () => {
			draft = null;
			sel = capture();
		},
		context: () => {
			const e = o.editor();
			if (!e) return '(editor not ready)';
			const s = capture();
			const p = o.page();
			const body = clip(markdown(e));
			const parts = [`Document (Markdown):\n"""\n${body.text}\n"""`];
			if (p?.header?.text || p?.footer?.text) parts.push(`Header: ${p.header?.text ?? '—'} · Footer: ${p.footer?.text ?? '—'}`);
			parts.push(s && s.to > s.from ? `Selected text:\n"""\n${clip(s.text, 20000).text}\n"""` : 'Nothing is selected (the cursor is where insert_markdown position "cursor" goes).');
			return parts.join('\n\n');
		},
		tools,
		preview: (ops: ProposedOp[]): PreviewItem[] => {
			const e = o.editor();
			return ops.map((op) => {
				const s = (op.args._sel as DocSel | null) ?? null;
				const after = op.name === 'replace_text' ? String(op.args.replace ?? '') : op.name === 'set_header_footer' ? [op.args.header, op.args.footer].filter((x) => x !== undefined).join('\n') : op.name === 'format_selection' || op.name === 'insert_toc' || op.name === 'run_action' ? '' : String(op.args.markdown ?? '');
				return { title: op.summary, before: e ? beforeText(e.state.doc, op, s) || undefined : undefined, after: after || undefined };
			});
		},
		apply: (ops) => {
			const e = o.editor();
			if (!e) return 'editor not ready';
			const docOps = ops.filter((x) => x.name !== 'set_header_footer' && x.name !== 'run_action');
			if (docOps.length) {
				const tr = e.state.tr;
				try {
					for (const op of docOps) applyDocOp(tr, op, (op.args._sel as DocSel | null) ?? null, e.schema);
				} catch (err) {
					return (err as Error).message;
				}
				e.view.dispatch(tr.scrollIntoView());
			}
			for (const op of ops.filter((x) => x.name === 'set_header_footer')) {
				const p = o.page();
				if (!p) continue;
				const align = op.args.align;
				o.setPage({ ...p, header: hf(p.header, op.args.header, align), footer: hf(p.footer, op.args.footer, align), differentFirst: op.args.different_first === undefined ? p.differentFirst : !!op.args.different_first });
			}
			for (const op of ops.filter((x) => x.name === 'run_action')) o.actions[op.args.action as DocAction]?.();
			return null;
		},
		quick: () =>
			Object.entries(t().ai.quickDoc).map(([id, [label, prompt]]) => ({ id, label, prompt, needsSelection: ['improve', 'formal', 'shorter', 'longer', 'fix', 'translate'].includes(id) })),
		selection: () => {
			const s = capture();
			if (!s || s.to <= s.from) return '';
			const words = s.text.trim().split(/\s+/).filter(Boolean).length;
			return `«${s.text.slice(0, 40)}${s.text.length > 40 ? '…' : ''}» (${t().doc.words(words)})`;
		}
	};
}
