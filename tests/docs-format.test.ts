// Document formatting (block C): paragraph spacing, first-line indent, Title/Subtitle/H4, super/subscript —
// HTML round trip through the shared schema and .docx output.
import { describe, expect, test } from 'bun:test';
import { getSchema, type JSONContent } from '@tiptap/core';
import { strFromU8, unzipSync } from 'fflate';
import { schemaExtensions } from '../src/lib/docs/extensions/index.ts';
import { buildDocx, docxBytes } from '../src/lib/docs/io/docx-export.ts';
import { defaultPage } from '../src/lib/docs/model.ts';

const doc: JSONContent = {
	type: 'doc',
	content: [
		{ type: 'paragraph', attrs: { docStyle: 'title' }, content: [{ type: 'text', text: 'Gran título' }] },
		{ type: 'paragraph', attrs: { docStyle: 'subtitle' }, content: [{ type: 'text', text: 'Subtítulo' }] },
		{ type: 'heading', attrs: { level: 4 }, content: [{ type: 'text', text: 'Nivel 4' }] },
		{ type: 'paragraph', attrs: { lineHeight: 1.5, spaceBefore: 12, spaceAfter: 6, firstLine: true }, content: [{ type: 'text', text: 'Texto con H' }, { type: 'text', text: '2', marks: [{ type: 'subscript' }] }, { type: 'text', text: 'O y m' }, { type: 'text', text: '2', marks: [{ type: 'superscript' }] }] }
	]
};

describe('document formatting', () => {
	test('attributes survive HTML (paste, import, export)', () => {
		// No DOM in Bun tests: check the schema's toDOM specs and feed parse rules fake elements.
		const schema = getSchema(schemaExtensions());
		const node = (j: JSONContent) => schema.nodeFromJSON(j);
		const dom = (j: JSONContent) => (schema.nodes[j.type!].spec.toDOM!(node(j)) as unknown as [string, Record<string, string>]);
		const [tag0, a0] = dom(doc.content![0]);
		expect(tag0).toBe('p');
		expect(a0['data-style']).toBe('title');
		expect(a0.class).toContain('doc-title');
		expect(dom(doc.content![2])[0]).toBe('h4');
		const a3 = dom(doc.content![3])[1];
		expect(a3.style).toContain('line-height: 1.5');
		expect(a3.style).toContain('margin-top: 12pt');
		expect(a3.style).toContain('margin-bottom: 6pt');
		expect(a3.style).toContain('text-indent');
		const markDom = (m: string) => (schema.marks[m].spec.toDOM!(schema.marks[m].create(), true) as unknown as [string])[0];
		expect(markDom('subscript')).toBe('sub');
		expect(markDom('superscript')).toBe('sup');

		const fake = (style: Record<string, string>, dataset: Record<string, string> = {}, className = '') =>
			({ style, dataset, className, tagName: 'P', classList: { contains: (c: string) => className.split(' ').includes(c) }, getAttribute: () => null, hasAttribute: () => false }) as unknown as HTMLElement;
		const parse = (type: string, el: HTMLElement) => {
			const rule = schema.nodes[type].spec.parseDOM!.find((r) => r.tag === 'p' || r.tag?.startsWith('h'))!;
			return (rule.getAttrs as (e: HTMLElement) => Record<string, unknown>)(el);
		};
		expect(parse('paragraph', fake({}, { style: 'title' })).docStyle).toBe('title');
		expect(parse('paragraph', fake({}, {}, 'doc-subtitle')).docStyle).toBe('subtitle');
		expect(parse('paragraph', fake({ lineHeight: '1.5', marginTop: '12pt', marginBottom: '6pt', textIndent: '12.7mm' }))).toMatchObject({ lineHeight: 1.5, spaceBefore: 12, spaceAfter: 6, firstLine: true });
		expect(parse('paragraph', fake({ textIndent: '0px' })).firstLine).toBe(false);
	});

	test('.docx gets styles, spacing, first-line indent and vertical alignment', async () => {
		const files = unzipSync(new Uint8Array(await docxBytes(await buildDocx(doc, defaultPage('es'), async () => null))));
		const xml = strFromU8(files['word/document.xml']);
		const styles = strFromU8(files['word/styles.xml']);
		expect(xml).toContain('w:val="Title"');
		expect(xml).toContain('w:val="Subtitle"');
		expect(xml).toContain('w:val="Heading4"');
		expect(xml).toMatch(/w:line="360"/);
		expect(xml).toMatch(/w:before="240"/);
		expect(xml).toMatch(/w:after="120"/);
		expect(xml).toMatch(/w:firstLine="\d+"/);
		expect(xml).toContain('w:val="superscript"');
		expect(xml).toContain('w:val="subscript"');
		expect(styles).toContain('w:styleId="Title"');
	});
});
