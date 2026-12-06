// Legacy PowerPoint 97-2003 (.ppt) import, lossy: one slide per slide with its title and body texts and the
// slide size. Text comes from the SlideListWithText container (in slide order); when a file keeps its text in the
// slides' drawings instead, the text boxes of each Slide container are used. Images, shapes, layout and
// formatting are lost. Spec: [MS-PPT] records (8-byte header: ver/instance, type, length).
import CFB from 'cfb';
import { newSlide } from '../layouts.ts';
import { themeById } from '../themes.ts';
import { textDoc, type ShapeEl, type Slide, type SlidesContent } from '../model.ts';
import { richText } from '../../ai/slide-ops.ts';

export class PptError extends Error {
	constructor(readonly kind: 'encrypted' | 'invalid') {
		super(kind);
	}
}

const u16 = (b: Uint8Array, o: number) => b[o] | (b[o + 1] << 8);
const u32 = (b: Uint8Array, o: number) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0;

const T = { slwt: 0x0ff0, slidePersist: 0x03f3, textHeader: 0x0f9f, textChars: 0x0fa0, textBytes: 0x0fa8, slide: 0x03ee, document: 0x03e8, documentAtom: 0x03e9, cryptSession: 0x2f14 };

type Rec = { type: number; inst: number; container: boolean; start: number; end: number };

function* records(b: Uint8Array, start: number, end: number): Generator<Rec> {
	let o = start;
	while (o + 8 <= end) {
		const vi = u16(b, o);
		const type = u16(b, o + 2);
		const len = u32(b, o + 4);
		const rec = { type, inst: vi >> 4, container: (vi & 0x0f) === 0x0f, start: o + 8, end: Math.min(end, o + 8 + len) };
		yield rec;
		o = rec.end;
	}
}

function* deep(b: Uint8Array, start: number, end: number): Generator<Rec> {
	for (const r of records(b, start, end)) {
		yield r;
		if (r.container) yield* deep(b, r.start, r.end);
	}
}

const textOf = (b: Uint8Array, r: Rec) => {
	let s = '';
	if (r.type === T.textChars) for (let o = r.start; o + 1 < r.end; o += 2) s += String.fromCharCode(u16(b, o));
	else for (let o = r.start; o < r.end; o++) s += String.fromCharCode(b[o]);
	return s.replace(/\x0b/g, '\n');
};

type Box = { kind: number; text: string };
/** TextHeader types: 0 title, 6 center title; 1 body, 5 center body, 7 half body, 8 quarter body; 4 other. */
const isTitle = (k: number) => k === 0 || k === 6;

function collect(b: Uint8Array, start: number, end: number, splitAt?: number): Box[][] {
	const slides: Box[][] = [];
	let cur: Box[] | null = splitAt === undefined ? [] : null;
	let kind = 4;
	for (const r of deep(b, start, end)) {
		if (splitAt !== undefined && r.type === splitAt) {
			cur = [];
			slides.push(cur);
		} else if (r.type === T.textHeader) kind = u32(b, r.start);
		else if ((r.type === T.textChars || r.type === T.textBytes) && cur) {
			const text = textOf(b, r).replace(/\r+$/, '');
			if (text.trim()) cur.push({ kind, text });
		}
	}
	if (splitAt === undefined && cur) slides.push(cur);
	return slides;
}

export function readPpt(data: ArrayBuffer | Uint8Array): SlidesContent {
	let cfb: CFB.CFB$Container;
	try {
		cfb = CFB.read(data instanceof Uint8Array ? data : new Uint8Array(data), { type: 'array' });
	} catch {
		throw new PptError('invalid');
	}
	if (CFB.find(cfb, 'EncryptedSummary')) throw new PptError('encrypted');
	const e = CFB.find(cfb, 'PowerPoint Document');
	if (!e?.content) throw new PptError('invalid');
	const b = e.content instanceof Uint8Array ? e.content : new Uint8Array(e.content as ArrayLike<number>);

	let size = { w: 960, h: 720 };
	let slides: Box[][] = [];
	for (const r of records(b, 0, b.length)) {
		if (r.type !== T.document) continue;
		for (const d of records(b, r.start, r.end)) {
			if (d.type === T.documentAtom) {
				// Master units: 576 per inch → px at 96 dpi.
				const w = Math.round((u32(b, d.start) / 576) * 96);
				const h = Math.round((u32(b, d.start + 4) / 576) * 96);
				if (w > 100 && h > 100) size = { w, h };
			} else if (d.type === T.cryptSession) throw new PptError('encrypted');
			else if (d.type === T.slwt && d.inst === 0) slides = collect(b, d.start, d.end, T.slidePersist);
		}
		break;
	}
	// Text kept in the slides' drawings: one Slide container per slide, in stream order.
	if (!slides.some((s) => s.length)) {
		slides = [];
		for (const r of records(b, 0, b.length)) if (r.type === T.slide) slides.push(collect(b, r.start, r.end)[0] ?? []);
	}
	if (!slides.length) slides = [[]];

	const content: SlidesContent = { v: 1, size, theme: themeById('simple'), slides: [] };
	content.slides = slides.map((boxes): Slide => {
		const title = boxes.filter((x) => isTitle(x.kind)).map((x) => x.text).join(' ');
		const body = boxes.filter((x) => !isTitle(x.kind)).map((x) => x.text);
		const centered = boxes.some((x) => x.kind === 6 || x.kind === 5);
		const s = newSlide(content, !body.length ? (title ? 'titleOnly' : 'blank') : centered && body.length === 1 && body[0].split('\r').length <= 2 ? 'title' : 'titleBody');
		const elements = s.elements.map((el) => {
			if (el.kind !== 'shape' || !el.ph) return el;
			if (el.ph === 'title' && title) return { ...el, text: textDoc(title.replace(/\r/g, ' ')) } as ShapeEl;
			if ((el.ph === 'body' || el.ph === 'subtitle') && body.length) {
				const lines = body.join('\r').split('\r').filter((l) => l.trim());
				return { ...el, text: el.ph === 'body' && lines.length > 1 ? richText(lines.map((l) => `- ${l}`).join('\n')) : textDoc(lines.join('\n')) } as ShapeEl;
			}
			return el;
		});
		return { ...s, elements };
	});
	return content;
}
