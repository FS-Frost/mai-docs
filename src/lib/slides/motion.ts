// Slide animations (blocks E2 + H), pure: click steps, the timeline of a step, what each element looks like at a
// step (hidden by a pending entrance or a played exit, moved by played motion paths) and motion path geometry.
// Paths are SVG-like strings (absolute M L C Z) in slide px relative to the element's position before the path.
import type { Anim, AnimEffect, AnimKind, Slide } from './model.ts';

export type Pt = { x: number; y: number };

export const ANIM_KINDS: AnimKind[] = ['entr', 'emph', 'exit', 'path'];
export const EFFECTS: Record<AnimKind, AnimEffect[]> = {
	entr: ['appear', 'fade', 'fly', 'zoom', 'wipe'],
	emph: ['pulse', 'spin', 'teeter', 'blink'],
	exit: ['appear', 'fade', 'fly', 'zoom', 'wipe'],
	path: ['line', 'arc', 'custom']
};
export const animKind = (a: Pick<Anim, 'kind'>): AnimKind => a.kind ?? 'entr';
/** Effects without a duration (appear / disappear). */
export const instant = (a: Pick<Anim, 'effect' | 'kind'>) => a.effect === 'appear' && (animKind(a) === 'entr' || animKind(a) === 'exit');
export const hasDir = (a: Pick<Anim, 'effect' | 'kind'>) => ((animKind(a) === 'entr' || animKind(a) === 'exit') && (a.effect === 'fly' || a.effect === 'wipe')) || (animKind(a) === 'path' && a.effect !== 'custom');

/** Click steps of a slide's animations: `stepOf` = 1-based step at which each anim plays. */
export function animSteps(s: Pick<Slide, 'anims'>): { steps: number; stepOf: Map<string, number> } {
	const stepOf = new Map<string, number>();
	let step = 0;
	for (const [i, a] of (s.anims ?? []).entries()) {
		if (a.trigger === 'click' || i === 0) step++;
		stepOf.set(a.id, step);
	}
	return { steps: step, stepOf };
}

/** Anims of a step with absolute start delays ('with' = with the previous, 'after' = when the previous ends), by element. */
export function stepTimeline(s: Pick<Slide, 'anims'>, step: number): { playing: Map<string, Anim[]>; length: number } {
	const { stepOf } = animSteps(s);
	const playing = new Map<string, Anim[]>();
	// Like PowerPoint: effects run in groups; 'with' joins the current group, 'after' starts a group when it ends.
	let groupStart = 0;
	let groupEnd = 0;
	let first = true;
	for (const a of s.anims ?? []) {
		if (stepOf.get(a.id) !== step) continue;
		if (a.trigger === 'after' && !first) groupStart = groupEnd;
		first = false;
		const start = groupStart + (a.delay ?? 0);
		const dur = instant(a) ? 0 : a.dur;
		playing.set(a.el, [...(playing.get(a.el) ?? []), { ...a, delay: start, dur }]);
		groupEnd = Math.max(groupEnd, start + dur);
	}
	return { playing, length: groupEnd };
}

/**
 * Elements at a step: hidden (an entrance not played yet when it is the element's first effect, or an exit
 * already played) and offset by the motion paths played so far.
 */
export function stateAt(s: Pick<Slide, 'anims'>, step: number): { hidden: Set<string>; offset: Map<string, Pt> } {
	const { stepOf } = animSteps(s);
	const hidden = new Set<string>();
	const offset = new Map<string, Pt>();
	const seen = new Set<string>();
	for (const a of s.anims ?? []) {
		if (!seen.has(a.el)) {
			seen.add(a.el);
			if (animKind(a) === 'entr') hidden.add(a.el);
		}
	}
	for (const a of s.anims ?? []) {
		if ((stepOf.get(a.id) ?? 0) > step) continue;
		const k = animKind(a);
		if (k === 'entr') hidden.delete(a.el);
		else if (k === 'exit') hidden.add(a.el);
		else if (k === 'path' && a.path) {
			const e = pathEnd(a.path);
			const o = offset.get(a.el) ?? { x: 0, y: 0 };
			offset.set(a.el, { x: o.x + e.x, y: o.y + e.y });
		}
	}
	return { hidden, offset };
}

/** Elements hidden at a step. */
export const hiddenAt = (s: Pick<Slide, 'anims'>, step: number) => stateAt(s, step).hidden;

/**
 * What to draw while `step` plays: elements visible before or after it are shown (entrances start hidden from
 * their first keyframe, exits end hidden by their fill), offsets are the ones before the step (paths animate
 * from there).
 */
export function playingView(s: Pick<Slide, 'anims'>, step: number): { hidden: Set<string>; offset: Map<string, Pt> } {
	const before = stateAt(s, step - 1);
	const after = stateAt(s, step);
	return { hidden: new Set([...before.hidden].filter((id) => after.hidden.has(id))), offset: before.offset };
}

// ---------- Paths ----------

/** Preset path: a straight line or a half-ellipse arc of `dist` px towards `dir`. */
export function pathFor(effect: AnimEffect, dir: Anim['dir'] = 'r', dist = 200): string {
	const v = { l: [-1, 0], r: [1, 0], u: [0, -1], d: [0, 1] }[dir ?? 'r'];
	const ex = v[0] * dist;
	const ey = v[1] * dist;
	if (effect !== 'arc') return `M0,0L${ex},${ey}`;
	// Bulge to the left of the direction of travel (up when moving right), like PowerPoint's "Arc" path.
	const bx = v[1] * dist * 0.66;
	const by = -v[0] * dist * 0.66;
	return `M0,0C${bx},${by} ${ex + bx},${ey + by} ${ex},${ey}`;
}

type Seg = { cmd: 'M' | 'L' | 'C' | 'Z'; pts: Pt[] };

function segments(d: string): Seg[] {
	const toks = d.match(/[MLCZmlcz]|-?\d*\.?\d+(?:e[-+]?\d+)?/g) ?? [];
	const out: Seg[] = [];
	let cmd: Seg['cmd'] | null = null;
	let nums: number[] = [];
	const flush = () => {
		if (!cmd) return;
		const n = cmd === 'C' ? 6 : cmd === 'Z' ? 0 : 2;
		if (n === 0) out.push({ cmd, pts: [] });
		for (let i = 0; n && i + n <= nums.length; i += n) {
			const pts: Pt[] = [];
			for (let j = 0; j < n; j += 2) pts.push({ x: nums[i + j], y: nums[i + j + 1] });
			// Extra pairs after M are implicit L (SVG rule).
			out.push({ cmd: cmd === 'M' && i > 0 ? 'L' : cmd, pts });
		}
		nums = [];
	};
	for (const t of toks) {
		if (/[MLCZ]/i.test(t)) {
			flush();
			cmd = t.toUpperCase() as Seg['cmd'];
		} else nums.push(Number(t));
	}
	flush();
	return out;
}

/** Points along the path (curves sampled), starting at the first point. */
export function pathPoints(d: string, perCurve = 16): Pt[] {
	const pts: Pt[] = [];
	let cur: Pt = { x: 0, y: 0 };
	let start: Pt = cur;
	for (const s of segments(d)) {
		if (s.cmd === 'M') {
			cur = start = s.pts[0];
			pts.push(cur);
		} else if (s.cmd === 'L') {
			cur = s.pts[0];
			pts.push(cur);
		} else if (s.cmd === 'C') {
			const [c1, c2, p] = s.pts;
			for (let i = 1; i <= perCurve; i++) {
				const t = i / perCurve;
				const u = 1 - t;
				pts.push({ x: u * u * u * cur.x + 3 * u * u * t * c1.x + 3 * u * t * t * c2.x + t * t * t * p.x, y: u * u * u * cur.y + 3 * u * u * t * c1.y + 3 * u * t * t * c2.y + t * t * t * p.y });
			}
			cur = p;
		} else if (s.cmd === 'Z') {
			cur = start;
			pts.push(cur);
		}
	}
	return pts.length ? pts : [{ x: 0, y: 0 }];
}

export function pathEnd(d: string): Pt {
	const p = pathPoints(d, 1);
	return p[p.length - 1];
}

const r6 = (v: number) => Math.round(v * 1e6) / 1e6;

/** Our path → PowerPoint animMotion path (fractions of the slide size, "E" at the end). */
export function toPptxPath(d: string, w: number, h: number): string {
	return `${segments(d)
		.map((s) => `${s.cmd} ${s.pts.map((p) => `${r6(p.x / w)} ${r6(p.y / h)}`).join(' ')}`.trim())
		.join(' ')} E`;
}

/** PowerPoint animMotion path → ours (px). Relative commands (lowercase) are made absolute. */
export function fromPptxPath(p: string, w: number, h: number): string {
	const toks = p.match(/[MLCZEmlcze]|-?\d*\.?\d+(?:e[-+]?\d+)?/g) ?? [];
	let out = '';
	let cmd = '';
	let rel = false;
	let nums: number[] = [];
	let cur: Pt = { x: 0, y: 0 };
	const fmt = (v: number) => String(Math.round(v * 100) / 100);
	const flush = () => {
		if (!cmd) return;
		if (cmd === 'Z') out += 'Z';
		const n = cmd === 'C' ? 6 : 2;
		for (let i = 0; cmd !== 'Z' && i + n <= nums.length; i += n) {
			const base = rel ? cur : { x: 0, y: 0 };
			const pts: Pt[] = [];
			for (let j = 0; j < n; j += 2) pts.push({ x: base.x + nums[i + j] * w, y: base.y + nums[i + j + 1] * h });
			out += `${cmd}${pts.map((q) => `${fmt(q.x)},${fmt(q.y)}`).join(' ')}`;
			cur = pts[pts.length - 1];
		}
		nums = [];
	};
	for (const t of toks) {
		if (/[a-z]/i.test(t)) {
			flush();
			if (t === 'E' || t === 'e') {
				cmd = '';
				continue;
			}
			rel = t === t.toLowerCase();
			cmd = t.toUpperCase();
		} else nums.push(Number(t));
	}
	flush();
	return out.startsWith('M') ? out : `M0,0${out}`;
}
