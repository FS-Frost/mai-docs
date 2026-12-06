// Markdown → HTML for the preview and the HTML/print exports. GitHub flavour (tables, strikethrough, autolinks, task
// lists) with markdown-it. Pure: sanitizing (DOMPurify, needs a DOM), code highlighting (highlight.js, loaded on
// demand) and app image URLs are passed in. Block elements carry data-line="<source line>" for scroll sync.
import MarkdownIt from 'markdown-it';
type MD = InstanceType<typeof MarkdownIt>;
import { MAI_BLOB } from './model.ts';

export type RenderOptions = {
	/** HTML of a fenced block, or '' to let markdown-it escape it. */
	highlight?: (code: string, lang: string) => string;
	/** Object URL / data URL / path for an app image id; undefined keeps the reference. */
	image?: (id: string) => string | undefined;
	/** Cleans the final HTML (raw HTML in Markdown is allowed, then sanitized). Identity in tests. */
	sanitize: (html: string) => string;
	/** Adds data-line attributes (preview); off for exports. */
	lines?: boolean;
};

/** Task list items: "- [ ] text" / "- [x] text" → disabled checkbox + class, like GitHub. */
function taskLists(md: MD) {
	md.core.ruler.after('inline', 'mai-tasks', (state) => {
		const toks = state.tokens;
		for (let i = 2; i < toks.length; i++) {
			const inline = toks[i];
			if (inline.type !== 'inline' || toks[i - 1].type !== 'paragraph_open' || toks[i - 2].type !== 'list_item_open') continue;
			const m = /^\[([ xX])\]\s+/.exec(inline.content);
			if (!m || !inline.children?.length) continue;
			const first = inline.children[0];
			if (first.type !== 'text' || !/^\[[ xX]\]/.test(first.content)) continue;
			first.content = first.content.replace(/^\[[ xX]\]\s*/, '');
			const box = new state.Token('html_inline', '', 0);
			box.content = `<input type="checkbox" class="task-check" disabled${m[1] === ' ' ? '' : ' checked'}> `;
			inline.children.unshift(box);
			toks[i - 2].attrJoin('class', 'task-item');
			// The list itself gets a class so its bullets can be hidden.
			for (let j = i - 3; j >= 0; j--) {
				if ((toks[j].type === 'bullet_list_open' || toks[j].type === 'ordered_list_open') && toks[j].level === toks[i - 2].level - 1) {
					if (!String(toks[j].attrGet('class') ?? '').includes('task-list')) toks[j].attrJoin('class', 'task-list');
					break;
				}
			}
		}
	});
}

/** data-line on block tokens that have a source map (headings, paragraphs, lists, tables, fences, quotes…). */
function sourceLines(md: MD) {
	md.core.ruler.push('mai-lines', (state) => {
		for (const t of state.tokens) if (t.map && t.level === 0 && (t.nesting === 1 || t.type === 'fence' || t.type === 'hr' || t.type === 'code_block' || t.type === 'html_block')) t.attrSet('data-line', String(t.map[0]));
	});
}

export function createRenderer(opts: RenderOptions) {
	const md: MD = new MarkdownIt({
		html: true,
		linkify: true,
		typographer: false,
		highlight: (code, lang) => (opts.highlight ? opts.highlight(code, lang) : '')
	});
	md.use(taskLists);
	if (opts.lines) md.use(sourceLines);
	// Fences keep data-line (markdown-it's default fence renderer ignores token attrs on <pre>).
	const fence = md.renderer.rules.fence!;
	md.renderer.rules.fence = (tokens, idx, o, env, self) => {
		const html = fence(tokens, idx, o, env, self);
		const line = tokens[idx].attrGet('data-line');
		return line === null ? html : html.replace(/^<pre/, `<pre data-line="${line}"`);
	};
	// App images: mai-blob:<id> → the URL given by opts.image.
	const image = md.renderer.rules.image!;
	md.renderer.rules.image = (tokens, idx, o, env, self) => {
		const t = tokens[idx];
		const src = String(t.attrGet('src') ?? '');
		if (src.startsWith(MAI_BLOB)) t.attrSet('src', opts.image?.(src.slice(MAI_BLOB.length)) ?? src);
		return image(tokens, idx, o, env, self);
	};
	// Links open outside the app.
	md.renderer.rules.link_open = (tokens, idx, o, _env, self) => {
		const t = tokens[idx];
		if (!/^#/.test(String(t.attrGet('href') ?? ''))) {
			t.attrSet('target', '_blank');
			t.attrSet('rel', 'noopener noreferrer');
		}
		return self.renderToken(tokens, idx, o);
	};
	// mai-blob: URLs are not in markdown-it's allowed schemes: allow them (and data:image) explicitly.
	const validate = md.validateLink.bind(md);
	md.validateLink = (url: string) => url.startsWith(MAI_BLOB) || /^data:image\/(png|jpe?g|gif|webp|svg\+xml);/i.test(url) || validate(url);
	return (text: string) => opts.sanitize(md.render(text));
}

/** highlight.js with its common languages, loaded once on demand. Returns a highlight function for createRenderer. */
let hl: Promise<(code: string, lang: string) => string> | undefined;
export function loadHighlighter() {
	return (hl ??= import('highlight.js/lib/common').then(({ default: hljs }) => (code: string, lang: string) => {
		const name = lang.trim().split(/\s+/)[0]?.toLowerCase();
		try {
			const out = name && hljs.getLanguage(name) ? hljs.highlight(code, { language: name, ignoreIllegals: true }).value : hljs.highlightAuto(code).value;
			return `<pre class="hljs"><code class="hljs${name ? ` language-${escapeAttr(name)}` : ''}">${out}</code></pre>`;
		} catch {
			return '';
		}
	}));
}

const escapeAttr = (s: string) => s.replace(/[^\w+#.-]/g, '');

/** True when the text has a fenced code block (the highlighter is only loaded then). */
export const hasFence = (text: string) => /^\s{0,3}(```|~~~)/m.test(text);
