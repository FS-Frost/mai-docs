// Structure nodes (block D):
// - `tableOfContents`: atom block listing the document's headings; the editor draws it live with a node view
//   (entries jump to the heading). Exports expand it (`docs/structure.ts`; docx writes linked entries).
// - `footnote`: inline atom carrying its text (`text` attr). Numbered by a CSS counter in document order; the
//   notes are listed under the document (`components/docs/Footnotes.svelte`) and become real footnotes in .docx.
import { Node, mergeAttributes } from '@tiptap/core';
import { headingsOf } from '../structure.ts';

declare module '@tiptap/core' {
	interface Commands<ReturnType> {
		structure: {
			insertTableOfContents: () => ReturnType;
			insertFootnote: (text?: string) => ReturnType;
		};
	}
}

/** Text of the empty table of contents (set by the editor page in the UI language). */
let tocEmpty = '';
export const setTocLabels = (l: { empty: string }) => (tocEmpty = l.empty);

export const TableOfContents = Node.create({
	name: 'tableOfContents',
	group: 'block',
	atom: true,
	selectable: true,
	draggable: true,
	parseHTML: () => [{ tag: 'nav[data-toc]' }],
	renderHTML: ({ HTMLAttributes }) => ['nav', mergeAttributes(HTMLAttributes, { 'data-toc': '', class: 'doc-toc' })],
	addCommands() {
		return {
			insertTableOfContents:
				() =>
				({ commands }) =>
					commands.insertContent({ type: this.name })
		};
	},
	addNodeView() {
		return ({ editor }) => {
			const dom = document.createElement('nav');
			dom.className = 'doc-toc';
			dom.dataset.toc = '';
			dom.contentEditable = 'false';
			const render = () => {
				let heads;
				try {
					heads = headingsOf(editor.state.doc);
				} catch {
					return;
				}
				dom.replaceChildren();
				if (!heads.length) {
					const p = document.createElement('p');
					p.className = 'doc-toc-empty';
					p.textContent = tocEmpty;
					dom.append(p);
				}
				for (const h of heads) {
					const a = document.createElement('a');
					a.className = `doc-toc-l${h.level}`;
					a.textContent = h.text || '…';
					a.href = '#';
					a.addEventListener('mousedown', (e) => e.preventDefault());
					a.addEventListener('click', (e) => {
						e.preventDefault();
						editor.chain().focus().setTextSelection(h.pos + 1).run();
						(editor.view.nodeDOM(h.pos) as HTMLElement | null)?.scrollIntoView({ block: 'start', behavior: 'smooth' });
					});
					dom.append(a);
				}
			};
			queueMicrotask(render);
			editor.on('update', render);
			return {
				dom,
				ignoreMutation: () => true,
				stopEvent: (e: Event) => (e.type === 'click' || e.type === 'mousedown') && !!(e.target as HTMLElement).closest?.('a'),
				destroy: () => editor.off('update', render)
			};
		};
	}
});

export const Footnote = Node.create({
	name: 'footnote',
	group: 'inline',
	inline: true,
	atom: true,
	selectable: true,
	addAttributes() {
		return { text: { default: '', parseHTML: (el) => el.getAttribute('data-footnote') ?? '', renderHTML: (a) => ({ 'data-footnote': a.text ?? '' }) } };
	},
	parseHTML: () => [{ tag: 'sup[data-footnote]' }],
	renderHTML: ({ HTMLAttributes }) => ['sup', mergeAttributes(HTMLAttributes, { class: 'footnote-ref' })],
	renderText: () => '',
	addCommands() {
		return {
			insertFootnote:
				(text = '') =>
				({ commands }) =>
					commands.insertContent({ type: this.name, attrs: { text } })
		};
	},
	addKeyboardShortcuts() {
		// Google Docs: Ctrl+Alt+F inserts a footnote.
		return { 'Mod-Alt-f': () => this.editor.commands.insertFootnote() };
	}
});
