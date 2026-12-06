// Markdown file kind: pure model, outline, formatting commands, renderer (GitHub flavour, data-line, images) and the
// assistant operations on the source text.
import { describe, expect, test } from 'bun:test';
import { blobIdsIn, countWords, mapBlobRefs, newMdContent, previewLines } from '../src/lib/md/model.ts';
import { mdHeadings, sectionRange } from '../src/lib/md/outline.ts';
import { codeBlock, continueList, horizontalRule, insertImageRef, insertLink, insertTable, setBlock, toggleWrap, type Edit } from '../src/lib/md/format.ts';
import { createRenderer } from '../src/lib/md/render.ts';
import { applyMdOp, mdBeforeText, minimalChange } from '../src/lib/ai/md-ops.ts';
import { versionSummary } from '../src/lib/storage/version-summary.ts';
import { TEMPLATES } from '../src/lib/files/templates.ts';

const run = (text: string, e: Edit) => ({ text: text.slice(0, e.from) + e.insert + text.slice(e.to), sel: [e.anchor, e.head] });

describe('model', () => {
	test('content keeps the text exactly; blob refs are listed and rewritten', () => {
		const t = 'a\r\n![x](mai-blob:ab-1) and ![y](mai-blob:cd-2) ![x](mai-blob:ab-1)\n';
		expect(newMdContent(t)).toEqual({ v: 1, kind: 'md', text: t });
		expect(blobIdsIn(t)).toEqual(['ab-1', 'cd-2']);
		expect(mapBlobRefs(t, (id) => (id === 'ab-1' ? 'images/1.png' : undefined))).toBe('a\r\n![x](images/1.png) and ![y](mai-blob:cd-2) ![x](images/1.png)\n');
	});
	test('word count, preview lines and version summary skip markers', () => {
		expect(countWords('# Hola mundo\n\n- uno, dos')).toEqual({ words: 4, chars: 24 });
		expect(previewLines('# Title\n\n- [ ] task **one**\n```\ncode here\n```\n[link](http://x)')).toEqual(['Title', 'task one', 'code here', 'link']);
		expect(versionSummary('md', newMdContent('## A\ntext'))).toEqual(['A', 'text']);
	});
});

describe('outline', () => {
	const text = '# One\n\nintro\n\n## Two\n```\n# not a heading\n```\nSetext\n======\n\n### Three\nbody\n## Four\n';
	test('ATX and setext headings, fenced code skipped', () => {
		expect(mdHeadings(text)).toEqual([
			{ level: 1, text: 'One', line: 0 },
			{ level: 2, text: 'Two', line: 4 },
			{ level: 1, text: 'Setext', line: 8 },
			{ level: 3, text: 'Three', line: 11 },
			{ level: 2, text: 'Four', line: 13 }
		]);
	});
	test('section range ends before the next heading of the same or higher level', () => {
		const hs = mdHeadings(text);
		expect(sectionRange(text, hs[1])).toEqual({ from: 4, to: 7 });
		expect(sectionRange(text, hs[3])).toEqual({ from: 11, to: 12 });
	});
});

describe('formatting commands', () => {
	test('bold wraps the selection, the word at the caret, or inserts a placeholder; toggles off', () => {
		let r = run('hello world', toggleWrap('hello world', { from: 0, to: 5 }, 'bold', 'text'));
		expect(r.text).toBe('**hello** world');
		r = run(r.text, toggleWrap(r.text, { from: 2, to: 7 }, 'bold', 'text'));
		expect(r.text).toBe('hello world');
		expect(run('hello world', toggleWrap('hello world', { from: 8, to: 8 }, 'italic', 'text')).text).toBe('hello *world*');
		const e = toggleWrap('a  b', { from: 2, to: 2 }, 'code', 'text');
		expect(run('a  b', e).text).toBe('a `text` b');
		expect([e.anchor, e.head]).toEqual([3, 7]);
	});
	test('block prefixes on every selected line, toggled off when all have it; headings replace headings', () => {
		const t = 'one\ntwo\nthree';
		const r = run(t, setBlock(t, { from: 0, to: 7 }, 'ordered'));
		expect(r.text).toBe('1. one\n2. two\nthree');
		expect(run(r.text, setBlock(r.text, { from: 0, to: 8 }, 'ordered')).text).toBe('one\ntwo\nthree');
		expect(run('## Old', setBlock('## Old', { from: 3, to: 3 }, 'h1')).text).toBe('# Old');
		expect(run('- [ ] a', setBlock('- [ ] a', { from: 0, to: 0 }, 'task')).text).toBe('a');
		expect(run('- a', setBlock('- a', { from: 0, to: 0 }, 'quote')).text).toBe('> a');
	});
	test('link, image, code block, rule and table', () => {
		const l = insertLink('see docs', { from: 4, to: 8 }, 'text');
		expect(run('see docs', l).text).toBe('see [docs](https://)');
		expect('see [docs](https://)'.slice(l.anchor, l.head)).toBe('https://');
		expect(run('a', insertImageRef('a', { from: 1, to: 1 }, 'id1', 'pic')).text).toBe('a\n\n![pic](mai-blob:id1)\n');
		expect(run('x = 1', codeBlock('x = 1', { from: 0, to: 0 })).text).toBe('```\nx = 1\n```');
		expect(run('', horizontalRule('', { from: 0, to: 0 })).text).toBe('---\n');
		expect(run('', insertTable('', { from: 0, to: 0 }, 2, 1, (i) => `C${i}`)).text).toBe('| C1 | C2 |\n| --- | --- |\n|     |     |\n');
	});
	test('Enter continues lists, numbers and tasks; ends on an empty item', () => {
		expect(run('- a', continueList('- a', 3)!).text).toBe('- a\n- ');
		expect(run('9. a', continueList('9. a', 4)!).text).toBe('9. a\n10. ');
		expect(run('- [x] done', continueList('- [x] done', 10)!).text).toBe('- [x] done\n- [ ] ');
		expect(run('a\n- ', continueList('a\n- ', 4)!).text).toBe('a\n');
		expect(continueList('plain', 5)).toBeNull();
	});
});

describe('renderer', () => {
	const render = createRenderer({ sanitize: (h) => h, lines: true, image: (id) => (id === 'a1' ? 'blob:xyz' : undefined), highlight: (c, l) => (l ? `<pre class="hljs"><code>${l}|${c}</code></pre>` : '') });
	test('GitHub flavour: tables, strikethrough, autolinks, task lists', () => {
		const html = render('| a | b |\n|---|---|\n| 1 | 2 |\n\n~~old~~ https://example.com\n\n- [ ] todo\n- [x] done\n');
		expect(html).toContain('<table data-line="0">');
		expect(html).toContain('<s>old</s>');
		expect(html).toContain('<a href="https://example.com" target="_blank" rel="noopener noreferrer">');
		expect(html).toContain('<ul class="task-list" data-line="6">');
		expect(html).toContain('<input type="checkbox" class="task-check" disabled> todo');
		expect(html).toContain('disabled checked> done');
	});
	test('data-line on blocks and fences; highlighted code; app images resolved', () => {
		const html = render('# T\n\n```js\nx\n```\n\n![p](mai-blob:a1) ![q](mai-blob:zz)');
		expect(html).toContain('<h1 data-line="0">T</h1>');
		expect(html).toContain('<pre data-line="2" class="hljs"><code>js|x\n</code></pre>');
		expect(html).toContain('<img src="blob:xyz" alt="p">');
		expect(html).toContain('<img src="mai-blob:zz" alt="q">');
	});
	test('raw HTML goes through the sanitizer; javascript: links are refused by markdown-it', () => {
		let seen = '';
		const r = createRenderer({ sanitize: (h) => ((seen = h), 'clean') });
		expect(r('<details><summary>s</summary>x</details>')).toBe('clean');
		expect(seen).toContain('<details>');
		expect(createRenderer({ sanitize: (h) => h })('[x](javascript:alert(1))')).not.toContain('href="javascript');
	});
});

describe('assistant operations on the source', () => {
	const text = '# Plan\n\nIntro text.\n\n## Goals\n\n- one\n- two\n\n## Notes\n\nSome notes.\n';
	test('replace the selection (found again when the text moved), replace text, insert at positions', () => {
		const sel = { from: 8, to: 19, text: 'Intro text.' };
		expect(applyMdOp(text, { name: 'replace_selection', args: { markdown: 'New intro.' } }, sel)).toContain('# Plan\n\nNew intro.\n');
		expect(applyMdOp('X' + text, { name: 'replace_selection', args: { markdown: 'Moved.' } }, sel)).toContain('Moved.');
		expect(applyMdOp(text, { name: 'replace_text', args: { find: 'notes', replace: 'ideas', all: true } }, null)).toContain('## ideas\n\nSome ideas.');
		expect(applyMdOp(text, { name: 'insert_markdown', args: { markdown: '## End', position: 'end' } }, null).endsWith('Some notes.\n\n## End\n')).toBe(true);
		expect(applyMdOp(text, { name: 'insert_markdown', args: { markdown: '- three', position: 'section_end', heading: 'Goals' } }, null)).toContain('- two\n\n- three\n\n## Notes');
	});
	test('replace or delete a section body; preview shows what is replaced', () => {
		const op = { name: 'replace_section', args: { heading: 'goals', markdown: '1. first' } };
		expect(applyMdOp(text, op, null)).toContain('## Goals\n\n1. first\n\n## Notes');
		expect(applyMdOp(text, { name: 'replace_section', args: { heading: 'Notes', markdown: '' } }, null).endsWith('## Notes\n')).toBe(true);
		expect(mdBeforeText(text, op, null)).toBe('- one\n- two');
		expect(() => applyMdOp(text, { name: 'replace_section', args: { heading: 'Nope', markdown: 'x' } }, null)).toThrow();
	});
	test('one minimal change turns the old text into the new one', () => {
		const a = 'abc hello xyz';
		const b = 'abc HELLO there xyz';
		const c = minimalChange(a, b);
		expect(a.slice(0, c.from) + c.insert + a.slice(c.to)).toBe(b);
		expect(c).toEqual({ from: 4, to: 9, insert: 'HELLO there' });
	});
});

describe('templates', () => {
	test('Markdown templates build Markdown content in both languages', () => {
		const md = TEMPLATES.filter((t) => t.kind === 'md');
		expect(md.length).toBe(3);
		for (const t of md) for (const l of ['es', 'en'] as const) {
			const c = t.build(l) as { kind: string; text: string };
			expect(c.kind).toBe('md');
			expect(mdHeadings(c.text).length).toBeGreaterThan(0);
		}
	});
});
