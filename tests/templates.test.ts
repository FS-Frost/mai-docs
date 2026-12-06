// Templates: every one builds in both languages, formulas evaluate, and Office export accepts the result.
import { describe, expect, test } from 'bun:test';
import { TEMPLATES } from '../src/lib/files/templates.ts';
import { Engine } from '../src/lib/sheets/formula/engine.ts';
import { cellKey } from '../src/lib/sheets/addr.ts';
import { fromContent, type WorkbookContent } from '../src/lib/sheets/model.ts';
import { writeXlsx } from '../src/lib/sheets/io/xlsx.ts';
import { buildDocx, docxBytes } from '../src/lib/docs/io/docx-export.ts';
import { writePptx } from '../src/lib/slides/io/pptx-write.ts';
import type { DocContent } from '../src/lib/docs/model.ts';
import type { SlidesContent } from '../src/lib/slides/model.ts';

describe('templates', () => {
	test('there are templates of every kind with names in both languages', () => {
		for (const k of ['doc', 'sheet', 'slides', 'md'] as const) expect(TEMPLATES.filter((t) => t.kind === k).length).toBeGreaterThanOrEqual(3);
		for (const t of TEMPLATES) {
			// "README" is the same word in both languages.
			if (t.id !== 'md-readme') expect(t.name(true)).not.toBe(t.name(false));
			expect(t.desc(true).length).toBeGreaterThan(5);
		}
	});

	for (const tpl of TEMPLATES)
		test(`${tpl.id} builds and exports (es, en)`, async () => {
			for (const locale of ['es', 'en'] as const) {
				const c = tpl.build(locale);
				if (tpl.kind === 'doc') {
					const d = c as DocContent;
					expect(d.doc.content?.length).toBeGreaterThan(3);
					const bytes = await docxBytes(await buildDocx(d.doc, d.page, async () => null));
					expect(bytes.byteLength).toBeGreaterThan(1000);
				} else if (tpl.kind === 'sheet') {
					const wb = fromContent(c as WorkbookContent);
					new Engine(wb).rebuild();
					for (const cell of wb.sheets[0].cells.values()) if (cell.f) expect(typeof cell.v).toBe('number');
					expect((await writeXlsx(wb)).byteLength).toBeGreaterThan(1000);
				} else if (tpl.kind === 'md') {
					const m = c as { kind: string; text: string };
					expect(m.kind).toBe('md');
					expect(m.text.split('\n').length).toBeGreaterThan(10);
				} else {
					const s = c as SlidesContent;
					expect(s.slides.length).toBeGreaterThanOrEqual(4);
					expect((await writePptx(s, async () => null)).byteLength).toBeGreaterThan(1000);
				}
			}
		});

	test('the budget balance adds income and expenses', () => {
		const wb = fromContent(TEMPLATES.find((t) => t.id === 'sheet-budget')!.build('en') as WorkbookContent);
		new Engine(wb).rebuild();
		const s = wb.sheets[0];
		expect(s.cells.get(cellKey(9, 2))?.v).toBe(4000 - 1500 - 500 - 150 - 200);
	});
});
