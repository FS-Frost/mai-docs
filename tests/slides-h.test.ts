// Presentations block H: emphasis, exit and motion path animations (state per step, paths, .pptx round trip).
import { describe, expect, test } from 'bun:test';
import { strFromU8, unzipSync } from 'fflate';
import { readPptx } from '../src/lib/slides/io/pptx-read.ts';
import { writePptx } from '../src/lib/slides/io/pptx-write.ts';
import type { Anim } from '../src/lib/slides/model.ts';
import { fromPptxPath, pathEnd, pathFor, pathPoints, playingView, stateAt, stepTimeline, toPptxPath } from '../src/lib/slides/motion.ts';
import { checkPackage } from './pptx-check.ts';
import { deck, PNG } from './slides-fixture.ts';

const anims: Anim[] = [
	{ id: '1', el: 'a', effect: 'fade', dur: 500, trigger: 'click' },
	{ id: '2', el: 'a', kind: 'emph', effect: 'spin', dur: 1000, trigger: 'click' },
	{ id: '3', el: 'a', kind: 'path', effect: 'line', dir: 'r', dist: 200, path: pathFor('line', 'r', 200), dur: 2000, trigger: 'with' },
	{ id: '5', el: 'a', kind: 'path', effect: 'line', path: 'M0,0L0,-50', dur: 500, trigger: 'after' },
	{ id: '4', el: 'b', kind: 'exit', effect: 'fly', dir: 'd', dur: 600, trigger: 'click' }
];
const s = { anims };

describe('state per step', () => {
	test('entrances hide until played, exits hide after, paths add up', () => {
		expect([...stateAt(s, 0).hidden]).toEqual(['a']);
		expect(stateAt(s, 0).offset.size).toBe(0);
		expect([...stateAt(s, 1).hidden]).toEqual([]);
		expect(stateAt(s, 2).offset.get('a')).toEqual({ x: 200, y: -50 });
		expect([...stateAt(s, 3).hidden]).toEqual(['b']);
	});

	test('while a step plays: exits stay visible, paths start from the previous offset', () => {
		const v = playingView(s, 3);
		expect(v.hidden.has('b')).toBe(false);
		const v1 = playingView(s, 1);
		// The entering element is shown (its keyframes hide it until it starts).
		expect(v1.hidden.has('a')).toBe(false);
		expect(playingView(s, 2).offset.get('a')).toBeUndefined();
	});

	test('timeline groups several effects of one element', () => {
		const tl = stepTimeline(s, 2);
		expect(tl.playing.get('a')?.map((a) => [a.id, a.delay, a.dur])).toEqual([
			['2', 0, 1000],
			['3', 0, 2000],
			['5', 2000, 500]
		]);
		expect(tl.length).toBe(2500);
	});
});

describe('paths', () => {
	test('presets, sampling and end point', () => {
		expect(pathFor('line', 'u', 100)).toBe('M0,0L0,-100');
		const arc = pathFor('arc', 'r', 300);
		expect(pathEnd(arc)).toEqual({ x: 300, y: 0 });
		const pts = pathPoints(arc, 8);
		expect(pts.length).toBe(9);
		// The arc bulges up when moving right.
		expect(Math.min(...pts.map((p) => p.y))).toBeLessThan(-100);
		expect(pathPoints('M0,0L10,0L10,10Z').at(-1)).toEqual({ x: 0, y: 0 });
	});

	test('PowerPoint path ↔ ours (fractions of the slide, relative commands)', () => {
		const p = toPptxPath('M0,0L320,-180C0,0 10,10 640,360', 1280, 720);
		expect(p).toBe('M 0 0 L 0.25 -0.25 C 0 0 0.007813 0.013889 0.5 0.5 E');
		expect(fromPptxPath(p, 1280, 720)).toBe('M0,0L320,-180C0,0 10,10 640,360');
		// Relative commands are made absolute.
		expect(fromPptxPath('m 0 0 l 0.25 0 l 0 0.5 E', 1000, 500)).toBe('M0,0L250,0L250,250');
	});
});

describe('.pptx', () => {
	test('round trip of entrance, emphasis, exit and motion paths', async () => {
		const c = deck();
		const slide = c.slides[3];
		slide.anims = [
			{ id: 'x1', el: 's1', effect: 'zoom', dur: 500, trigger: 'click' },
			{ id: 'x2', el: 's1', kind: 'emph', effect: 'pulse', dur: 800, trigger: 'click' },
			{ id: 'x3', el: 's1', kind: 'emph', effect: 'spin', dur: 1200, trigger: 'with' },
			{ id: 'x4', el: 's1', kind: 'emph', effect: 'teeter', dur: 1000, trigger: 'after' },
			{ id: 'x5', el: 's1', kind: 'emph', effect: 'blink', dur: 600, trigger: 'click' },
			{ id: 'x6', el: 's1', kind: 'path', effect: 'arc', dir: 'r', dist: 200, path: pathFor('arc', 'r', 200), dur: 2000, trigger: 'click' },
			{ id: 'x7', el: 'i1', kind: 'exit', effect: 'wipe', dir: 'l', dur: 700, trigger: 'click' },
			{ id: 'x8', el: 's1', kind: 'exit', effect: 'appear', dur: 0, trigger: 'after' }
		];
		const files = unzipSync(await writePptx(c, async () => ({ data: PNG, extension: 'png' })));
		checkPackage(files);
		const xml = strFromU8(files['ppt/slides/slide4.xml']);
		for (const cls of ['entr', 'emph', 'exit', 'path']) expect(xml).toContain(`presetClass="${cls}"`);
		expect(xml).toContain('<p:animRot by="21600000">');
		expect(xml).toContain('<p:animMotion origin="layout" path="M 0 0 C ');
		expect(xml).toContain('transition="out" filter="wipe(');
		// Every animation of a built shape has its own grpId and bldP entry.
		const grp = [...xml.matchAll(/<p:bldP spid="(\d+)" grpId="(\d+)"/g)].map((m) => `${m[1]}:${m[2]}`);
		expect(new Set(grp).size).toBe(grp.length);
		expect(grp.length).toBe(7);
		const { content, animsApprox } = await readPptx(unzipSync2(files), { putBlob: async () => 'b' });
		expect(animsApprox).toBe(false);
		const back = content.slides[3].anims!;
		expect(back.map((a) => [a.kind ?? 'entr', a.effect, a.trigger, a.dur])).toEqual([
			['entr', 'zoom', 'click', 500],
			['emph', 'pulse', 'click', 800],
			['emph', 'spin', 'with', 1200],
			['emph', 'teeter', 'after', 1000],
			['emph', 'blink', 'click', 600],
			['path', 'custom', 'click', 2000],
			['exit', 'wipe', 'click', 700],
			['exit', 'appear', 'after', 0]
		]);
		expect(back[6].dir).toBe('l');
		expect(pathEnd(back[5].path!)).toEqual({ x: 200, y: 0 });
	});
});

/** Re-zip the unzipped package (readPptx takes bytes). */
function unzipSync2(files: Record<string, Uint8Array>): Uint8Array {
	// eslint-disable-next-line @typescript-eslint/no-require-imports
	const { zipSync } = require('fflate') as typeof import('fflate');
	return zipSync(files);
}
