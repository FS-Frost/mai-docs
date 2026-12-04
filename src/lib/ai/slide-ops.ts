// Assistant edits on a presentation, pure: each op maps SlidesContent → SlidesContent. Ops are validated by
// replaying them on a draft during the turn and replayed again on the current deck when accepted (one commit =
// one undo step). Slide numbers are 1-based and refer to the deck after earlier ops of the same proposal.
import { newSlide } from '../slides/layouts.ts';
import { LAYOUTS, textDoc, textOf, type El, type LayoutKind, type Placeholder, type ShapeEl, type Slide, type SlidesContent } from '../slides/model.ts';

export type SlideOp = { name: string; args: Record<string, unknown> };
export type NewSlide = { layout?: string; title?: string; subtitle?: string; body?: string; body2?: string; notes?: string };

const PHS: Placeholder[] = ['title', 'subtitle', 'body', 'body2'];

/** Text with "- " / "* " lines becomes a bullet list; "1. " lines a numbered list; otherwise paragraphs. */
export function richText(text: string) {
	const lines = text.replace(/\r\n?/g, '\n').split('\n').filter((l, i, a) => l.trim() || (i > 0 && i < a.length - 1));
	if (lines.length && lines.every((l) => /^\s*[-*•]\s+/.test(l))) return textDoc(lines.map((l) => l.replace(/^\s*[-*•]\s+/, '')).join('\n'), 'bullet');
	if (lines.length && lines.every((l) => /^\s*\d+[.)]\s+/.test(l))) return textDoc(lines.map((l) => l.replace(/^\s*\d+[.)]\s+/, '')).join('\n'), 'ordered');
	return textDoc(lines.join('\n'));
}

function index(c: SlidesContent, n: unknown): number {
	const i = Number(n) - 1;
	if (!Number.isInteger(i) || i < 0 || i >= c.slides.length) throw new Error(`Slide ${String(n)} does not exist (1–${c.slides.length})`);
	return i;
}

function fill(s: Slide, d: NewSlide): Slide {
	const elements = s.elements.map((e) => {
		if (e.kind !== 'shape' || !e.ph) return e;
		const text = d[e.ph as keyof NewSlide];
		return typeof text === 'string' && text.trim() ? ({ ...e, text: richText(text) } as El) : e;
	});
	return { ...s, elements, notes: d.notes ?? s.notes };
}

/** The element a set_text targets: by id, or by placeholder role. */
function findShape(s: Slide, target: string): ShapeEl {
	const el = s.elements.find((e) => e.id === target) ?? s.elements.find((e) => e.kind === 'shape' && e.ph === target);
	if (!el || el.kind !== 'shape' || el.locked) throw new Error(`No text box "${target}" on that slide (use an element id or ${PHS.join('/')})`);
	return el;
}

export function applySlideOp(c: SlidesContent, op: SlideOp, current = 0): SlidesContent {
	const a = op.args;
	switch (op.name) {
		case 'add_slides': {
			const list = Array.isArray(a.slides) ? (a.slides as NewSlide[]) : [];
			if (!list.length || list.length > 30) throw new Error('slides must have 1 to 30 items');
			const after = a.after === undefined ? current + 1 : Number(a.after);
			if (!Number.isInteger(after) || after < 0 || after > c.slides.length) throw new Error(`after must be 0–${c.slides.length}`);
			const made = list.map((d) => {
				const kind = (LAYOUTS.includes(d.layout as LayoutKind) ? d.layout : d.body2 ? 'twoCol' : d.body ? 'titleBody' : 'titleOnly') as LayoutKind;
				return fill(newSlide(c, kind), d);
			});
			const slides = [...c.slides];
			slides.splice(after, 0, ...made);
			return { ...c, slides };
		}
		case 'set_text': {
			const i = index(c, a.slide);
			const el = findShape(c.slides[i], String(a.element ?? 'body'));
			const slides = c.slides.map((s, k) => (k === i ? { ...s, elements: s.elements.map((e) => (e.id === el.id ? ({ ...e, text: richText(String(a.text ?? '')) } as El) : e)) } : s));
			return { ...c, slides };
		}
		case 'set_notes': {
			const i = index(c, a.slide);
			return { ...c, slides: c.slides.map((s, k) => (k === i ? { ...s, notes: String(a.notes ?? '') } : s)) };
		}
		case 'delete_slides': {
			const list = (Array.isArray(a.slides) ? a.slides : [a.slides]).map((n) => index(c, n));
			if (list.length >= c.slides.length) throw new Error('Cannot delete every slide');
			const drop = new Set(list);
			return { ...c, slides: c.slides.filter((_, k) => !drop.has(k)) };
		}
		case 'move_slide': {
			const from = index(c, a.from);
			const to = index(c, a.to);
			const slides = [...c.slides];
			const [s] = slides.splice(from, 1);
			slides.splice(to, 0, s);
			return { ...c, slides };
		}
		case 'set_layout': {
			const i = index(c, a.slide);
			if (!LAYOUTS.includes(a.layout as LayoutKind)) throw new Error(`layout must be one of ${LAYOUTS.join(', ')}`);
			// Keep the texts of matching placeholders.
			const old = c.slides[i];
			const texts: NewSlide = {};
			for (const e of old.elements) if (e.kind === 'shape' && e.ph) texts[e.ph] = textOf(e.text);
			const others = old.elements.filter((e) => !(e.kind === 'shape' && e.ph));
			const next = fill(newSlide(c, a.layout as LayoutKind), { ...texts, notes: old.notes });
			return { ...c, slides: c.slides.map((s, k) => (k === i ? { ...next, id: old.id, background: old.background, transition: old.transition, elements: [...next.elements, ...others] } : s)) };
		}
		default:
			throw new Error(`Unknown edit ${op.name}`);
	}
}

export const replay = (c: SlidesContent, ops: SlideOp[], current = 0) => ops.reduce((acc, op) => applySlideOp(acc, op, current), c);

/** Slides of `next` that are new or changed compared with `prev`. */
export function changedSlides(prev: SlidesContent, next: SlidesContent): Slide[] {
	const before = new Map(prev.slides.map((s) => [s.id, JSON.stringify(s)]));
	return next.slides.filter((s) => before.get(s.id) !== JSON.stringify(s));
}

/** Outline of the deck for the model: per slide, layout, text boxes (id, role, text) and notes. */
export function deckOutline(c: SlidesContent, current: number, maxText = 600): string {
	return c.slides
		.map((s, i) => {
			const boxes = s.elements
				.filter((e): e is ShapeEl => e.kind === 'shape' && !e.locked && !!(e.ph || textOf(e.text).trim()))
				.map((e) => `  - [${e.ph ?? 'text'} id=${e.id}] ${textOf(e.text).replace(/\s+/g, ' ').trim().slice(0, maxText) || '(empty)'}`);
			const other = s.elements.filter((e) => e.kind !== 'shape' && !e.locked).map((e) => e.kind);
			return [`Slide ${i + 1}${i === current ? ' [current]' : ''}${s.hidden ? ' [hidden]' : ''} — layout ${s.layout}${s.section !== undefined ? ` — section "${s.section}"` : ''}`, ...boxes, other.length ? `  - other: ${other.join(', ')}` : '', s.notes.trim() ? `  - notes: ${s.notes.trim().slice(0, maxText)}` : ''].filter(Boolean).join('\n');
		})
		.join('\n');
}
