// Headings of a Markdown text (pure), for the outline panel and the assistant: ATX (# Title) and setext
// (Title\n=====) headings, skipping fenced code blocks. Lines are 0-based.
export type MdHeading = { level: number; text: string; line: number };

export function mdHeadings(text: string): MdHeading[] {
	const lines = text.split(/\r?\n/);
	const out: MdHeading[] = [];
	let fence: string | null = null;
	for (let i = 0; i < lines.length; i++) {
		const l = lines[i];
		const f = /^\s{0,3}(`{3,}|~{3,})/.exec(l);
		if (f) {
			if (!fence) fence = f[1][0];
			else if (f[1][0] === fence) fence = null;
			continue;
		}
		if (fence) continue;
		const atx = /^\s{0,3}(#{1,6})\s+(.*?)\s*#*\s*$/.exec(l);
		if (atx) {
			out.push({ level: atx[1].length, text: clean(atx[2]), line: i });
			continue;
		}
		const next = lines[i + 1];
		if (next !== undefined && l.trim() && !/^\s{0,3}([-*+]|\d+[.)])\s/.test(l) && !/^\s{0,3}>/.test(l)) {
			if (/^\s{0,3}=+\s*$/.test(next)) out.push({ level: 1, text: clean(l), line: i });
			else if (/^\s{0,3}-+\s*$/.test(next) && !/^\s*$/.test(l)) out.push({ level: 2, text: clean(l), line: i });
		}
	}
	return out;
}

const clean = (s: string) => s.replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/[*_`~]+/g, '').trim();

/** The section of a heading: from its line to the line before the next heading of the same or a higher level. */
export function sectionRange(text: string, h: MdHeading): { from: number; to: number } {
	const all = mdHeadings(text);
	const next = all.find((x) => x.line > h.line && x.level <= h.level);
	const lines = text.split(/\r?\n/);
	return { from: h.line, to: (next ? next.line : lines.length) - 1 };
}
