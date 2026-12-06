<script lang="ts">
	// Markdown source editor (CodeMirror 6): Markdown highlighting with the app's tokens, find & replace panel,
	// list continuation on Enter, formatting shortcuts, pasted / dropped images stored in the app.
	import { onDestroy, onMount } from 'svelte';
	import { EditorState, type Extension } from '@codemirror/state';
	import { EditorView, keymap, drawSelection, highlightActiveLine, placeholder as cmPlaceholder, dropCursor, highlightSpecialChars } from '@codemirror/view';
	import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands';
	import { markdown, markdownLanguage } from '@codemirror/lang-markdown';
	import { HighlightStyle, syntaxHighlighting, indentOnInput } from '@codemirror/language';
	import { search, searchKeymap, openSearchPanel, closeSearchPanel, searchPanelOpen } from '@codemirror/search';
	import { tags } from '@lezer/highlight';
	import { continueList, insertImageRef, insertLink, toggleWrap, type Edit } from '../../md/format.ts';
	import { t } from '../../i18n/index.svelte.ts';

	let {
		text,
		readonly = false,
		onchange,
		oncursor,
		onscroll,
		onimages
	}: {
		text: string;
		readonly?: boolean;
		onchange: (text: string) => void;
		oncursor?: (line: number) => void;
		onscroll?: () => void;
		/** Stores image files and returns their ids (null when nothing was stored). */
		onimages?: (files: File[]) => Promise<string[] | null>;
	} = $props();

	let host = $state<HTMLDivElement>();
	let view: EditorView | null = null;

	export const getView = () => view;
	export const focus = () => view?.focus();

	/** Applies a format edit (md/format.ts) as one undo step. */
	export function apply(make: (text: string, sel: { from: number; to: number }) => Edit) {
		if (!view || readonly) return;
		const s = view.state;
		const { from, to } = s.selection.main;
		const e = make(s.doc.toString(), { from, to });
		view.dispatch({ changes: { from: e.from, to: e.to, insert: e.insert }, selection: { anchor: e.anchor, head: e.head }, scrollIntoView: true, userEvent: 'input.format' });
		view.focus();
	}

	/** First visible source line (0-based, with the fraction of it scrolled past). */
	export function topLine(): number {
		if (!view) return 0;
		const top = view.scrollDOM.scrollTop;
		const blk = view.lineBlockAtHeight(top);
		const line = view.state.doc.lineAt(blk.from).number - 1;
		return line + (blk.height ? Math.max(0, Math.min(1, (top - blk.top) / blk.height)) : 0);
	}
	/** Scrolls so that source line `line` (0-based, fractional) is at the top. */
	export function scrollToLine(line: number) {
		if (!view) return;
		const doc = view.state.doc;
		const n = Math.max(1, Math.min(doc.lines, Math.floor(line) + 1));
		const blk = view.lineBlockAt(doc.line(n).from);
		view.scrollDOM.scrollTop = blk.top + (line - Math.floor(line)) * blk.height;
	}
	/** Puts the caret at the start of a line and shows it (outline clicks). */
	export function goToLine(line: number) {
		if (!view) return;
		const doc = view.state.doc;
		const at = doc.line(Math.max(1, Math.min(doc.lines, line + 1))).from;
		view.dispatch({ selection: { anchor: at }, effects: EditorView.scrollIntoView(at, { y: 'start', yMargin: 24 }) });
		view.focus();
	}
	export function toggleSearch(replace = false) {
		if (!view) return;
		if (searchPanelOpen(view.state) && !replace) closeSearchPanel(view);
		else openSearchPanel(view);
	}

	// Markdown highlighting with the app's tokens (headings bigger and bold, markers faint, code in mono).
	const style = HighlightStyle.define([
		{ tag: tags.heading1, fontWeight: '700', fontSize: '1.3em' },
		{ tag: tags.heading2, fontWeight: '700', fontSize: '1.18em' },
		{ tag: tags.heading3, fontWeight: '700', fontSize: '1.08em' },
		{ tag: [tags.heading4, tags.heading5, tags.heading6], fontWeight: '700' },
		{ tag: tags.strong, fontWeight: '700' },
		{ tag: tags.emphasis, fontStyle: 'italic' },
		{ tag: tags.strikethrough, textDecoration: 'line-through' },
		{ tag: tags.link, color: 'var(--c-accent)' },
		{ tag: tags.url, color: 'var(--c-muted)', textDecoration: 'underline' },
		{ tag: tags.monospace, fontFamily: 'var(--font-mono)', color: 'var(--c-pdf)' },
		{ tag: tags.quote, color: 'var(--c-muted)', fontStyle: 'italic' },
		// Markers (#, *, -, 1., >, ```, |) are processingInstruction: faint, so the text stands out.
		{ tag: [tags.processingInstruction, tags.contentSeparator, tags.labelName], color: 'var(--c-faint)' },
		{ tag: [tags.angleBracket, tags.tagName, tags.attributeName], color: 'var(--c-sheet)' },
		{ tag: tags.meta, color: 'var(--c-faint)' }
	]);

	const theme = EditorView.theme({
		'&': { height: '100%', backgroundColor: 'var(--c-surface)', color: 'var(--c-fg)', fontSize: '14px' },
		'.cm-scroller': { fontFamily: 'var(--font-mono)', lineHeight: '1.6', overflow: 'auto' },
		'.cm-content': { padding: '16px 0', caretColor: 'var(--c-fg)', maxWidth: '900px' },
		'.cm-line': { padding: '0 20px' },
		'&.cm-focused': { outline: 'none' },
		'.cm-activeLine': { backgroundColor: 'color-mix(in srgb, var(--c-surface-2) 55%, transparent)' },
		'&.cm-focused .cm-selectionBackground, .cm-selectionBackground, ::selection': { backgroundColor: 'var(--c-sel-fill) !important' },
		'.cm-selectionBackground': { backgroundColor: 'var(--c-sel-fill)' },
		'.cm-cursor': { borderLeftColor: 'var(--c-fg)' },
		'.cm-placeholder': { color: 'var(--c-faint)' },
		'.cm-panels': { backgroundColor: 'var(--c-surface)', color: 'var(--c-fg)', fontFamily: 'var(--font-sans)' },
		'.cm-panels.cm-panels-top': { borderBottom: '1px solid var(--c-line)' },
		'.cm-search': { padding: '6px 10px', fontSize: '13px' },
		'.cm-search input, .cm-search button, .cm-search label': { fontSize: '13px' },
		'.cm-textfield': { backgroundColor: 'var(--c-surface)', color: 'var(--c-fg)', border: '1px solid var(--c-line)', borderRadius: '6px', padding: '2px 6px' },
		'.cm-button': { backgroundImage: 'none', backgroundColor: 'var(--c-surface-2)', color: 'var(--c-fg)', border: '1px solid var(--c-line)', borderRadius: '6px', padding: '2px 8px' },
		'.cm-searchMatch': { backgroundColor: 'color-mix(in srgb, var(--c-warn) 30%, transparent)' },
		'.cm-searchMatch.cm-searchMatch-selected': { backgroundColor: 'color-mix(in srgb, var(--c-warn) 55%, transparent)' }
	});

	/** CodeMirror's own texts (search panel) in the UI language. */
	function phrases(): Extension {
		const p = t().md.cm;
		return EditorState.phrases.of({
			Find: p.find,
			Replace: p.replace,
			next: p.next,
			previous: p.previous,
			all: p.all,
			'match case': p.matchCase,
			'by word': p.byWord,
			regexp: p.regexp,
			replace: p.replaceOne,
			'replace all': p.replaceAll,
			close: p.close,
			'current match': p.currentMatch,
			'on line': p.onLine
		});
	}

	function run(make: (text: string, sel: { from: number; to: number }) => Edit) {
		return (v: EditorView) => {
			if (readonly) return false;
			view = v;
			apply(make);
			return true;
		};
	}

	async function insertImages(files: File[], v: EditorView, at?: number) {
		const imgs = files.filter((f) => f.type.startsWith('image/'));
		if (!imgs.length || !onimages || readonly) return false;
		const ids = await onimages(imgs);
		if (!ids?.length) return true;
		if (at !== undefined) v.dispatch({ selection: { anchor: at } });
		for (const [i, id] of ids.entries()) apply((text, sel) => insertImageRef(text, sel, id, imgs[i].name.replace(/\.[^.]+$/, '')));
		return true;
	}

	onMount(() => {
		const state = EditorState.create({
			doc: text,
			extensions: [
				phrases(),
				highlightSpecialChars(),
				history(),
				drawSelection(),
				dropCursor(),
				indentOnInput(),
				highlightActiveLine(),
				EditorView.lineWrapping,
				markdown({ base: markdownLanguage }),
				syntaxHighlighting(style),
				search({ top: true }),
				cmPlaceholder(t().md.placeholder),
				EditorState.readOnly.of(readonly),
				EditorView.editable.of(!readonly),
				keymap.of([
					{ key: 'Mod-b', run: run((s, sel) => toggleWrap(s, sel, 'bold', t().md.sample)) },
					{ key: 'Mod-i', run: run((s, sel) => toggleWrap(s, sel, 'italic', t().md.sample)) },
					{ key: 'Mod-k', run: run((s, sel) => insertLink(s, sel, t().md.linkText)) },
					{ key: 'Mod-e', run: run((s, sel) => toggleWrap(s, sel, 'code', t().md.sample)) },
					{ key: 'Mod-Shift-x', run: run((s, sel) => toggleWrap(s, sel, 'strike', t().md.sample)) },
					{
						key: 'Enter',
						run: (v) => {
							if (readonly) return false;
							const sel = v.state.selection.main;
							if (!sel.empty) return false;
							const e = continueList(v.state.doc.toString(), sel.head);
							if (!e) return false;
							v.dispatch({ changes: { from: e.from, to: e.to, insert: e.insert }, selection: { anchor: e.anchor }, scrollIntoView: true, userEvent: 'input' });
							return true;
						}
					},
					indentWithTab,
					...searchKeymap.filter((k) => k.key !== 'Mod-f'),
					...defaultKeymap,
					...historyKeymap
				]),
				EditorView.updateListener.of((u) => {
					if (u.docChanged) onchange(u.state.doc.toString());
					if (u.selectionSet || u.docChanged) oncursor?.(u.state.doc.lineAt(u.state.selection.main.head).number - 1);
				}),
				EditorView.domEventHandlers({
					scroll: () => onscroll?.(),
					paste: (e, v) => {
						const files = [...(e.clipboardData?.files ?? [])];
						if (!files.some((f) => f.type.startsWith('image/'))) return false;
						e.preventDefault();
						void insertImages(files, v);
						return true;
					},
					drop: (e, v) => {
						const files = [...(e.dataTransfer?.files ?? [])];
						if (!files.some((f) => f.type.startsWith('image/'))) return false;
						e.preventDefault();
						const at = v.posAtCoords({ x: e.clientX, y: e.clientY }) ?? undefined;
						void insertImages(files, v, at);
						return true;
					}
				}),
				theme
			]
		});
		view = new EditorView({ state, parent: host! });
		if (!readonly) view.focus();
	});

	onDestroy(() => {
		view?.destroy();
		view = null;
	});
</script>

<div bind:this={host} class="h-full min-h-0" data-md-source></div>
