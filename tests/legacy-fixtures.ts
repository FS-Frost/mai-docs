// Synthetic Office 97-2003 files built from the specs ([MS-DOC], [MS-PPT]) for the legacy importers' tests.
import CFB from 'cfb';

const w16 = (b: Uint8Array, o: number, v: number) => ((b[o] = v & 255), (b[o + 1] = (v >> 8) & 255));
const w32 = (b: Uint8Array, o: number, v: number) => {
	for (let i = 0; i < 4; i++) b[o + i] = (v >>> (8 * i)) & 255;
};

function container(streams: Record<string, Uint8Array>): Uint8Array {
	const cfb = CFB.utils.cfb_new();
	for (const [name, data] of Object.entries(streams)) CFB.utils.cfb_add(cfb, name, data);
	return new Uint8Array(CFB.write(cfb, { type: 'array' }) as ArrayLike<number>);
}

type Para = { text: string; istd?: number; table?: boolean; ttp?: boolean; end?: '\r' | '\x07' };

/**
 * A .doc with: paragraphs (style istd; istd 1 = built-in Heading 1), table cells (fInTable, \x07 cell marks, a
 * row-end paragraph with fTtp) and one bold run (`bold` = text to make bold). Text is stored as UTF-16 in one piece.
 */
export function makeDoc(paras: Para[], bold?: string): Uint8Array {
	const TEXT = 0x400;
	const word = new Uint8Array(4096);
	w16(word, 0, 0xa5ec);
	w16(word, 2, 0x00c1);
	w16(word, 0x0a, 0x0200); // fWhichTblStm → 1Table
	const text = paras.map((p) => p.text + (p.end ?? (p.table ? '\x07' : '\r'))).join('');
	for (let i = 0; i < text.length; i++) w16(word, TEXT + i * 2, text.charCodeAt(i));
	w32(word, 0x4c, text.length);

	// Paragraph FKP (page 4): one run per paragraph.
	const pap = 4 * 512;
	const fcs: number[] = [TEXT];
	let at = 0;
	for (const p of paras) {
		at += p.text.length + 1;
		fcs.push(TEXT + at * 2);
	}
	const crun = paras.length;
	fcs.forEach((fc, i) => w32(word, pap + i * 4, fc));
	let free = 510; // PapxInFkp written downwards from the end (word-aligned)
	paras.forEach((p, i) => {
		const sprms: number[] = [];
		if (p.table || p.ttp) sprms.push(0x16, 0x24, 1);
		if (p.ttp) sprms.push(0x17, 0x24, 1);
		const content = [(p.istd ?? 0) & 255, ((p.istd ?? 0) >> 8) & 255, ...sprms];
		const bytes = content.length % 2 === 1 ? [(content.length + 1) / 2, ...content] : [0, content.length / 2, ...content];
		free -= bytes.length + (bytes.length % 2);
		free -= free % 2;
		bytes.forEach((b, k) => (word[pap + free + k] = b));
		word[pap + (crun + 1) * 4 + i * 13] = free / 2;
	});
	word[pap + 511] = crun;

	// Character FKP (page 5): runs before / bold / after.
	const chp = 5 * 512;
	const start = bold ? text.indexOf(bold) : -1;
	const cfcs = start >= 0 ? [TEXT, TEXT + start * 2, TEXT + (start + bold!.length) * 2, TEXT + text.length * 2] : [TEXT, TEXT + text.length * 2];
	const ccrun = cfcs.length - 1;
	cfcs.forEach((fc, i) => w32(word, chp + i * 4, fc));
	const boldAt = 500;
	word[chp + boldAt] = 3;
	word[chp + boldAt + 1] = 0x35;
	word[chp + boldAt + 2] = 0x08;
	word[chp + boldAt + 3] = 1;
	for (let i = 0; i < ccrun; i++) word[chp + (ccrun + 1) * 4 + i] = start >= 0 && i === 1 ? boldAt / 2 : 0;
	word[chp + 511] = ccrun;

	// Table stream: STSH (2 styles: Normal sti 0, Heading 1 sti 1), Clx, PlcBtePapx, PlcBteChpx.
	const table = new Uint8Array(256);
	let o = 0;
	const stsh = o;
	w16(table, o, 2); // cbStshi
	w16(table, o + 2, 2); // cstd
	o += 4;
	for (const sti of [0, 1]) {
		w16(table, o, 2); // cbStd
		w16(table, o + 2, sti);
		o += 4;
	}
	w32(word, 0xa2, stsh);
	w32(word, 0xa6, o - stsh);
	const clx = o;
	table[o] = 0x02;
	w32(table, o + 1, 16);
	w32(table, o + 5, 0);
	w32(table, o + 9, text.length);
	w16(table, o + 13, 0);
	w32(table, o + 15, TEXT);
	o += 21;
	w32(word, 0x1a2, clx);
	w32(word, 0x1a6, o - clx);
	const bteP = o;
	w32(table, o, TEXT);
	w32(table, o + 4, TEXT + text.length * 2);
	w32(table, o + 8, 4);
	o += 12;
	w32(word, 0x102, bteP);
	w32(word, 0x106, 12);
	const bteC = o;
	w32(table, o, TEXT);
	w32(table, o + 4, TEXT + text.length * 2);
	w32(table, o + 8, 5);
	o += 12;
	w32(word, 0xfa, bteC);
	w32(word, 0xfe, 12);
	return container({ WordDocument: word, '1Table': table });
}

/** A .ppt: slide size + SlideListWithText with, per slide, [textType, text] boxes (0 title, 1 body). */
export function makePpt(slides: [number, string][][], size = { w: 5760, h: 4320 }): Uint8Array {
	const rec = (type: number, body: Uint8Array, container = false, inst = 0) => {
		const h = new Uint8Array(8 + body.length);
		w16(h, 0, (inst << 4) | (container ? 0x0f : 0));
		w16(h, 2, type);
		w32(h, 4, body.length);
		h.set(body, 8);
		return h;
	};
	const cat = (parts: Uint8Array[]) => {
		const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
		let o = 0;
		for (const p of parts) (out.set(p, o), (o += p.length));
		return out;
	};
	const u32 = (v: number) => {
		const b = new Uint8Array(4);
		w32(b, 0, v);
		return b;
	};
	const docAtom = new Uint8Array(40);
	w32(docAtom, 0, size.w);
	w32(docAtom, 4, size.h);
	const items: Uint8Array[] = [];
	for (const s of slides) {
		items.push(rec(0x03f3, new Uint8Array(20)));
		for (const [kind, text] of s) {
			items.push(rec(0x0f9f, u32(kind)));
			// Bodies as 8-bit TextBytes, titles as UTF-16 TextChars (both kinds appear in real files).
			if (kind === 0) {
				const b = new Uint8Array(text.length * 2);
				for (let i = 0; i < text.length; i++) w16(b, i * 2, text.charCodeAt(i));
				items.push(rec(0x0fa0, b));
			} else items.push(rec(0x0fa8, Uint8Array.from([...text].map((c) => c.charCodeAt(0)))));
		}
	}
	const doc = rec(0x03e8, cat([rec(0x03e9, docAtom), rec(0x0ff0, cat(items), true, 0)]), true);
	return container({ 'PowerPoint Document': doc });
}
