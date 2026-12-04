<script lang="ts">
	// Footnotes listed under the document (also printed there): number + editable text. The text lives in the
	// `footnote` node's `text` attr; each edit is a setNodeMarkup (undoable). A new empty note gets the focus.
	import type { Editor } from '@tiptap/core';
	import { tick, untrack } from 'svelte';
	import { t } from '../../i18n/index.svelte.ts';
	import Icon from '../Icon.svelte';

	let { editor, ver, readonly }: { editor: Editor; ver: number; readonly: boolean } = $props();

	const notes = $derived.by(() => {
		void ver;
		const out: { pos: number; text: string }[] = [];
		editor.state.doc.descendants((n, pos) => {
			if (n.type.name === 'footnote') out.push({ pos, text: String(n.attrs.text ?? '') });
		});
		return out;
	});

	let list = $state<HTMLOListElement>();
	let lastCount = 0;

	/** Focus the text of note `i` (0-based). */
	export async function focusAt(i: number) {
		await tick();
		const el = list?.querySelectorAll<HTMLTextAreaElement>('textarea')[i];
		el?.focus();
		el?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
	}

	$effect(() => {
		const n = notes.length;
		untrack(() => {
			if (n > lastCount && !readonly) {
				// A note was inserted: focus the empty one right after the cursor.
				const at = editor.state.selection.from;
				const i = notes.findIndex((x) => !x.text && x.pos >= at - 1);
				if (i >= 0) void focusAt(i);
			}
			lastCount = n;
		});
	});

	function setText(pos: number, text: string) {
		const node = editor.state.doc.nodeAt(pos);
		if (node?.type.name !== 'footnote') return;
		editor.view.dispatch(editor.state.tr.setNodeMarkup(pos, undefined, { ...node.attrs, text }));
	}

	function remove(pos: number) {
		const node = editor.state.doc.nodeAt(pos);
		if (node?.type.name === 'footnote') editor.view.dispatch(editor.state.tr.delete(pos, pos + node.nodeSize));
		editor.commands.focus();
	}

	function back(pos: number) {
		editor.chain().focus().setTextSelection(pos + 1).run();
		(editor.view.domAtPos(pos + 1).node as HTMLElement | null)?.parentElement?.scrollIntoView({ block: 'center', behavior: 'smooth' });
	}
</script>

{#if notes.length}
	<section class="doc-footnotes" aria-label={t().doc.footnotes}>
		<ol bind:this={list}>
			{#each notes as n, i (n.pos)}
				<li class="group flex items-start gap-1.5">
					<button class="doc-fn-num" title={t().doc.footnote} onclick={() => back(n.pos)}>{i + 1}</button>
					{#if readonly}
						<span class="flex-1 whitespace-pre-wrap">{n.text}</span>
					{:else}
						<textarea
							class="doc-fn-text"
							rows="1"
							value={n.text}
							placeholder={t().doc.footnotePlaceholder}
							aria-label="{t().doc.footnote} {i + 1}"
							oninput={(e) => setText(n.pos, (e.currentTarget as HTMLTextAreaElement).value)}
							onkeydown={(e) => {
								if (e.key === 'Enter' && !e.shiftKey) {
									e.preventDefault();
									back(n.pos);
								} else if (e.key === 'Escape') back(n.pos);
							}}
						></textarea>
						<button class="no-print rounded p-0.5 text-[#999] opacity-0 group-hover:opacity-100 focus:opacity-100 hover:text-[#c33]" title={t().doc.deleteFootnote} aria-label={t().doc.deleteFootnote} onclick={() => remove(n.pos)}><Icon name="x" size={14} /></button>
					{/if}
				</li>
			{/each}
		</ol>
	</section>
{/if}
