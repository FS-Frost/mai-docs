// Slide sections (block F), pure. A section starts at a slide with `section` (its name); slides before the first
// such slide belong to no section. Moving a slide never moves a section break with it.
import type { Slide } from './model.ts';

export type SectionRange = { name: string | null; start: number; end: number };

export function sectionsOf(slides: Slide[]): SectionRange[] {
	const out: SectionRange[] = [];
	slides.forEach((s, i) => {
		if (s.section !== undefined || !out.length) out.push({ name: s.section ?? null, start: i, end: i });
		out[out.length - 1].end = i;
	});
	return out;
}

function strip(s: Slide): Slide {
	const n = { ...s };
	delete n.section;
	return n;
}

/**
 * Moves slide `from` so it lands before the slide now at `before` (`slides.length` = at the end).
 * A section break on the moved slide stays in place (passes to the next slide, or is dropped when that slide
 * already starts a section or there is none). With `intoSection`, the moved slide becomes the first slide of the
 * section that starts at `before`.
 */
export function moveSlideBefore(slides: Slide[], from: number, before: number, intoSection = false): { slides: Slide[]; index: number } {
	if (before === from || (before === from + 1 && !(intoSection && slides[before]?.section !== undefined))) return { slides, index: from };
	const out = [...slides];
	let s = out[from];
	let target: Slide | undefined = out[before];
	if (s.section !== undefined) {
		const next = out[from + 1];
		if (next && next.section === undefined) {
			out[from + 1] = { ...next, section: s.section };
			if (target === next) target = out[from + 1];
		}
		s = strip(s);
	}
	out.splice(from, 1);
	const at = target ? out.indexOf(target) : out.length;
	if (intoSection && target?.section !== undefined) {
		s = { ...s, section: target.section };
		out[at] = strip(target);
	}
	out.splice(at, 0, s);
	return { slides: out, index: at };
}

/** Moves the section starting at `start` before the section starting at `toStart` (`slides.length` = end). */
export function moveSectionBefore(slides: Slide[], start: number, toStart: number): Slide[] {
	const sec = sectionsOf(slides).find((x) => x.start === start);
	if (!sec || toStart === start || (toStart > sec.start && toStart <= sec.end + 1)) return slides;
	const out = [...slides];
	const block = out.splice(sec.start, sec.end - sec.start + 1);
	const at = toStart > sec.start ? toStart - block.length : toStart;
	out.splice(Math.max(0, Math.min(out.length, at)), 0, ...block);
	return out;
}
