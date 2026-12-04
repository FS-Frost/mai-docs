// Paragraph formatting like Google Docs' "Line & paragraph spacing" and paragraph styles:
// - lineHeight (1, 1.15, 1.5, 2…), spaceBefore / spaceAfter (pt), firstLine (first-line indent, 12.7 mm);
// - docStyle 'title' | 'subtitle' on paragraphs (the Title and Subtitle styles; headings use their level).
// Attributes render as inline styles / data attributes so HTML import/export and the docx writer can read them.
import { Extension } from '@tiptap/core';

const TYPES = ['paragraph', 'heading'];
export const FIRST_LINE_MM = 12.7;
export const LINE_HEIGHTS = [1, 1.15, 1.5, 2, 2.5, 3];

declare module '@tiptap/core' {
	interface Commands<ReturnType> {
		paragraphFormat: {
			setLineHeight: (v: number | null) => ReturnType;
			setParagraphSpacing: (p: { before?: number | null; after?: number | null }) => ReturnType;
			toggleFirstLine: () => ReturnType;
			setDocStyle: (s: 'title' | 'subtitle' | null) => ReturnType;
		};
	}
}

const pt = (s: string | undefined) => {
	const m = /([\d.]+)pt/.exec(s ?? '');
	return m ? Number(m[1]) : null;
};

export const ParagraphFormat = Extension.create({
	name: 'paragraphFormat',
	addGlobalAttributes() {
		return [
			{
				types: TYPES,
				attributes: {
					lineHeight: {
						default: null,
						parseHTML: (el) => {
							const v = Number((el as HTMLElement).style?.lineHeight);
							return Number.isFinite(v) && v > 0 ? v : null;
						},
						renderHTML: (a) => (a.lineHeight ? { style: `line-height: ${a.lineHeight}` } : {})
					},
					spaceBefore: {
						default: null,
						parseHTML: (el) => pt((el as HTMLElement).style?.marginTop),
						renderHTML: (a) => (a.spaceBefore != null ? { style: `margin-top: ${a.spaceBefore}pt` } : {})
					},
					spaceAfter: {
						default: null,
						parseHTML: (el) => pt((el as HTMLElement).style?.marginBottom),
						renderHTML: (a) => (a.spaceAfter != null ? { style: `margin-bottom: ${a.spaceAfter}pt` } : {})
					},
					firstLine: {
						default: false,
						parseHTML: (el) => !!(el as HTMLElement).style?.textIndent && !(el as HTMLElement).style.textIndent.startsWith('0'),
						renderHTML: (a) => (a.firstLine ? { style: `text-indent: ${FIRST_LINE_MM}mm` } : {})
					}
				}
			},
			{
				types: ['paragraph'],
				attributes: {
					docStyle: {
						default: null,
						parseHTML: (el) => {
							const s = (el as HTMLElement).dataset?.style ?? (el as HTMLElement).className;
							return /\btitle\b/.test(s) ? 'title' : /\bsubtitle\b/.test(s) ? 'subtitle' : null;
						},
						renderHTML: (a) => (a.docStyle ? { 'data-style': a.docStyle, class: `doc-${a.docStyle}` } : {})
					}
				}
			}
		];
	},
	addCommands() {
		const setAttrs =
			(attrs: Record<string, unknown>) =>
			({ commands }: { commands: { updateAttributes: (t: string, a: Record<string, unknown>) => boolean } }) => {
				let ok = false;
				for (const t of TYPES) ok = commands.updateAttributes(t, attrs) || ok;
				return ok;
			};
		return {
			setLineHeight: (v) => setAttrs({ lineHeight: v }),
			setParagraphSpacing:
				(p) =>
				({ commands }) => {
					const a: Record<string, unknown> = {};
					if (p.before !== undefined) a.spaceBefore = p.before;
					if (p.after !== undefined) a.spaceAfter = p.after;
					let ok = false;
					for (const t of TYPES) ok = commands.updateAttributes(t, a) || ok;
					return ok;
				},
			toggleFirstLine:
				() =>
				({ editor, commands }) => {
					const on = !!(editor.getAttributes('paragraph').firstLine || editor.getAttributes('heading').firstLine);
					let ok = false;
					for (const t of TYPES) ok = commands.updateAttributes(t, { firstLine: !on }) || ok;
					return ok;
				},
			setDocStyle:
				(s) =>
				({ chain }) =>
					chain().setParagraph().updateAttributes('paragraph', { docStyle: s }).run()
		};
	}
});
