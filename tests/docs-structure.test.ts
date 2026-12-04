// Document structure (block D): table of contents, footnotes, header/footer, table borders and cell colors —
// schema, export expansion (md/html/txt) and .docx output.
import { describe, expect, test } from 'bun:test';
import { getSchema, type JSONContent } from '@tiptap/core';
import { strFromU8, unzipSync } from 'fflate';
import { schemaExtensions } from '../src/lib/docs/extensions/index.ts';
import { tableBorderAttrs } from '../src/lib/docs/extensions/table-extras.ts';
import { buildDocx, docxBytes } from '../src/lib/docs/io/docx-export.ts';
import { jsonToMarkdown } from '../src/lib/docs/io/markdown.ts';
import { defaultPage, plainText, type PageSetup } from '../src/lib/docs/model.ts';
import { expandStructure, headingsOf, hfText, jsonFootnotes, jsonHeadings, marginBox } from '../src/lib/docs/structure.ts';

const p = (text: string, extra: JSONContent[] = []): JSONContent => ({ type: 'paragraph', content: [{ type: 'text', text }, ...extra] });
const h = (level: number, text: string): JSONContent => ({ type: 'heading', attrs: { level }, content: [{ type: 'text', text }] });
const cell = (text: string, attrs: Record<string, unknown> = {}): JSONContent => ({ type: 'tableCell', attrs, content: [p(text)] });

const doc: JSONContent = {
	type: 'doc',
	content: [
		{ type: 'tableOfContents' },
		h(1, 'Introducción'),
		p('Texto con nota', [{ type: 'footnote', attrs: { text: 'Fuente: INE 2024' } }, { type: 'text', text: ' y otra' }, { type: 'footnote', attrs: { text: 'Segunda nota' } }]),
		h(2, 'Detalle'),
		{ type: 'bulletList', content: [{ type: 'listItem', content: [h(3, 'En lista')] }] },
		{
			type: 'table',
			attrs: { borderWidth: 2, borderColor: '#ff0000' },
			content: [{ type: 'tableRow', content: [cell('A', { background: '#fff2cc' }), cell('B')] }]
		},
		{ type: 'table', attrs: { borderWidth: 0 }, content: [{ type: 'tableRow', content: [cell('x')] }] }
	]
};

describe('document structure', () => {
	test('headings and footnotes in document order', () => {
		expect(jsonHeadings(doc)).toEqual([
			{ level: 1, text: 'Introducción' },
			{ level: 2, text: 'Detalle' },
			{ level: 3, text: 'En lista' }
		]);
		expect(jsonFootnotes(doc)).toEqual(['Fuente: INE 2024', 'Segunda nota']);
		const pm = getSchema(schemaExtensions()).nodeFromJSON(doc);
		const live = headingsOf(pm);
		expect(live.map((x) => x.text)).toEqual(['Introducción', 'Detalle', 'En lista']);
		expect(pm.nodeAt(live[0].pos)?.type.name).toBe('heading');
	});

	test('schema renders and parses the new nodes and attributes', () => {
		const schema = getSchema(schemaExtensions());
		const fn = schema.nodes.footnote.create({ text: 'n1' });
		const [tag, attrs] = schema.nodes.footnote.spec.toDOM!(fn) as unknown as [string, Record<string, string>];
		expect(tag).toBe('sup');
		expect(attrs['data-footnote']).toBe('n1');
		const rule = schema.nodes.footnote.spec.parseDOM![0];
		expect(rule.tag).toBe('sup[data-footnote]');
		expect(schema.nodes.tableOfContents.spec.parseDOM![0].tag).toBe('nav[data-toc]');
		expect(tableBorderAttrs({ borderWidth: 2, borderColor: '#f00' }).style).toBe('--tb-w: 2pt; --tb-c: #f00');
		expect(tableBorderAttrs({ borderWidth: 0 })).toHaveProperty('data-noborder');
		expect(tableBorderAttrs({})).toEqual({});
		const c = schema.nodes.tableCell.create({ background: '#fff2cc' }, schema.nodes.paragraph.create());
		const cellAttrs = (schema.nodes.tableCell.spec.toDOM!(c) as unknown as [string, Record<string, string>])[1];
		expect(cellAttrs.style).toContain('background-color: #fff2cc');
	});

	test('exports without structure nodes expand them (markdown, text)', () => {
		const x = expandStructure(doc, { notes: 'Notas' });
		const md = jsonToMarkdown(x);
		expect(md).toContain('Introducción');
		expect(md.indexOf('Introducción')).toBeLessThan(md.indexOf('# Introducción'));
		expect(md).toContain('Fuente: INE 2024');
		expect(md).toContain('**Notas**');
		const txt = plainText(x);
		expect(txt).toContain('Texto con nota1 y otra2');
		expect(txt.trim().endsWith('Segunda nota')).toBe(true);
		// No notes, no extra section.
		expect(JSON.stringify(expandStructure({ type: 'doc', content: [p('a')] }, { notes: 'Notas' }))).not.toContain('Notas');
	});

	test('header and footer tokens', () => {
		expect(hfText('Página {page} de {pages}', 2, 7)).toBe('Página 2 de 7');
		expect(marginBox('bottom', { text: 'Pág. {page} de {pages}', align: 'center' })).toContain('@bottom-center { content: "Pág. " counter(page) " de " counter(pages);');
		expect(marginBox('top', { text: 'Dice "hola" \\ fin', align: 'right' })).toContain('content: "Dice \\"hola\\" \\\\ fin"');
		expect(marginBox('top', { text: 'x', align: 'left' }, true)).toContain('@top-left { content: none;');
		expect(marginBox('top', { text: '  ', align: 'left' })).toBe('');
		expect(marginBox('top', undefined)).toBe('');
	});

	test('.docx: linked table of contents, footnotes, header/footer fields, borders and cell colors', async () => {
		const page: PageSetup = { ...defaultPage('es'), header: { text: 'Informe anual', align: 'right' }, footer: { text: 'Página {page} de {pages}', align: 'center' }, differentFirst: true };
		const files = unzipSync(new Uint8Array(await docxBytes(await buildDocx(doc, page, async () => null))));
		const xml = strFromU8(files['word/document.xml']);
		// TOC entries link to bookmarks placed on every heading (also inside lists).
		for (let i = 1; i <= 3; i++) {
			expect(xml).toContain(`w:anchor="_Toc_mai_${i}"`);
			expect(xml).toMatch(new RegExp(`w:bookmarkStart[^>]*w:name="_Toc_mai_${i}"`));
		}
		expect(xml).toContain('w:val="TOC1"');
		expect(xml).toContain('w:val="TOC3"');
		// Footnotes.
		expect(xml.match(/<w:footnoteReference/g)?.length).toBe(2);
		const notes = strFromU8(files['word/footnotes.xml']);
		expect(notes).toContain('Fuente: INE 2024');
		expect(notes).toContain('Segunda nota');
		// Header / footer with fields; first page different.
		const parts = Object.keys(files);
		const headers = parts.filter((k) => /^word\/header\d+\.xml$/.test(k)).map((k) => strFromU8(files[k]));
		const footers = parts.filter((k) => /^word\/footer\d+\.xml$/.test(k)).map((k) => strFromU8(files[k]));
		expect(headers.some((x) => x.includes('Informe anual') && x.includes('w:val="right"'))).toBe(true);
		const foot = footers.find((x) => x.includes('Página'))!;
		expect(foot).toContain('PAGE');
		expect(foot).toContain('NUMPAGES');
		expect(xml).toContain('<w:titlePg');
		// Tables: 2 pt red borders (16 eighths), no borders, cell fill.
		expect(xml).toMatch(/w:sz="16"[^>]*w:color="FF0000"|w:color="FF0000"[^>]*w:sz="16"/);
		expect(xml).toContain('w:val="none"');
		expect(xml).toContain('w:fill="FFF2CC"');
	});
});
