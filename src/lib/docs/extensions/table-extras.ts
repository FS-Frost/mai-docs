// Table formatting (block D): cell background color, table border width/color, distribute columns.
// Cells render their color inline. Table attrs render as CSS variables on the table (HTML export) and, in the
// editor, as a node decoration on the table's node view wrapper (the resizable TableView draws its own <table>),
// from where `--tb-w` / `--tb-c` cascade to the cells (app.css).
import { Extension, findParentNode } from '@tiptap/core';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
import type { Node as PMNode } from '@tiptap/pm/model';

/** Border widths offered in the menu, in pt (null attr = default 0.75 pt; 0 = no borders). */
export const BORDER_WIDTHS = [0.5, 1, 1.5, 2, 3];

declare module '@tiptap/core' {
	interface Commands<ReturnType> {
		tableExtras: {
			setCellBackground: (color: string | null) => ReturnType;
			setTableBorders: (b: { width?: number | null; color?: string | null }) => ReturnType;
			distributeColumns: () => ReturnType;
		};
	}
}

/** Style + attributes of a table's border settings (shared by renderHTML and the editor decoration). */
export function tableBorderAttrs(a: Record<string, unknown>): Record<string, string> {
	const out: Record<string, string> = {};
	const vars: string[] = [];
	const w = a.borderWidth as number | null | undefined;
	const c = a.borderColor as string | null | undefined;
	if (w === 0) out['data-noborder'] = '';
	else if (w != null) vars.push(`--tb-w: ${w}pt`);
	if (c) vars.push(`--tb-c: ${c}`);
	if (vars.length) out.style = vars.join('; ');
	return out;
}

function decorations(doc: PMNode) {
	const decos: Decoration[] = [];
	doc.descendants((n, pos) => {
		if (n.type.name !== 'table') return true;
		const attrs = tableBorderAttrs(n.attrs);
		if (Object.keys(attrs).length) decos.push(Decoration.node(pos, pos + n.nodeSize, attrs));
		return true;
	});
	return DecorationSet.create(doc, decos);
}

export const TableExtras = Extension.create({
	name: 'tableExtras',
	addGlobalAttributes() {
		return [
			{
				types: ['tableCell', 'tableHeader'],
				attributes: {
					background: {
						default: null,
						parseHTML: (el) => (el as HTMLElement).getAttribute?.('data-bg') || (el as HTMLElement).style?.backgroundColor || null,
						renderHTML: (a) => (a.background ? { 'data-bg': a.background, style: `background-color: ${a.background}` } : {})
					}
				}
			},
			{
				types: ['table'],
				attributes: {
					borderWidth: {
						default: null,
						parseHTML: (el) => {
							if ((el as HTMLElement).hasAttribute?.('data-noborder')) return 0;
							const v = Number.parseFloat((el as HTMLElement).getAttribute?.('data-border-width') ?? '');
							return Number.isFinite(v) ? v : null;
						},
						renderHTML: (a) => (a.borderWidth != null ? { 'data-border-width': String(a.borderWidth), ...tableBorderAttrs({ borderWidth: a.borderWidth }) } : {})
					},
					borderColor: {
						default: null,
						parseHTML: (el) => (el as HTMLElement).getAttribute?.('data-border-color') || null,
						renderHTML: (a) => (a.borderColor ? { 'data-border-color': a.borderColor, ...tableBorderAttrs({ borderColor: a.borderColor }) } : {})
					}
				}
			}
		];
	},
	addCommands() {
		return {
			setCellBackground:
				(color) =>
				({ commands }) =>
					commands.setCellAttribute('background', color),
			setTableBorders:
				(b) =>
				({ state, tr, dispatch }) => {
					const t = findParentNode((n) => n.type.name === 'table')(state.selection);
					if (!t) return false;
					const attrs = { ...t.node.attrs };
					if (b.width !== undefined) attrs.borderWidth = b.width;
					if (b.color !== undefined) attrs.borderColor = b.color;
					if (dispatch) tr.setNodeMarkup(t.pos, undefined, attrs);
					return true;
				},
			distributeColumns:
				() =>
				({ state, tr, dispatch }) => {
					const t = findParentNode((n) => n.type.name === 'table')(state.selection);
					if (!t) return false;
					if (dispatch)
						t.node.descendants((n, off) => {
							if (n.type.name === 'tableCell' || n.type.name === 'tableHeader') {
								tr.setNodeMarkup(t.pos + 1 + off, undefined, { ...n.attrs, colwidth: null });
								return false;
							}
							return true;
						});
					return true;
				}
		};
	},
	addProseMirrorPlugins() {
		let lastDoc: PMNode | null = null;
		let lastSet = DecorationSet.empty;
		return [
			new Plugin({
				key: new PluginKey('mai-table-borders'),
				props: {
					decorations(state) {
						if (state.doc !== lastDoc) {
							lastDoc = state.doc;
							lastSet = decorations(state.doc);
						}
						return lastSet;
					}
				}
			})
		];
	}
});
