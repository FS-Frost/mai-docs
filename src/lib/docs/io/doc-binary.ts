// Legacy Word 97-2003 (.doc) import, lossy: text in order through the piece table, paragraphs with their style
// (built-in Heading 1-9 → headings), list paragraphs → bullet lists, tables (in-table paragraphs, cell marks and
// row ends), bold/italic/underline runs and field results. Images, footnotes, headers and fine formatting are lost.
// Spec: [MS-DOC] (FIB, Clx/PlcPcd, PlcBtePapx/Chpx + FKPs, STSH).
import CFB from 'cfb';
import type { JSONContent } from '@tiptap/core';

export class DocError extends Error {
	constructor(readonly kind: 'encrypted' | 'old' | 'invalid') {
		super(kind);
	}
}

type Para = { text: string; runs: Run[]; istd: number; inTable: boolean; ttp: boolean; list: boolean; endsCell: boolean };
type Run = { text: string; bold?: boolean; italic?: boolean; underline?: boolean };

const u16 = (b: Uint8Array, o: number) => b[o] | (b[o + 1] << 8);
const u32 = (b: Uint8Array, o: number) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0;

function stream(cfb: CFB.CFB$Container, name: string): Uint8Array | null {
	const e = CFB.find(cfb, name);
	if (!e?.content) return null;
	return e.content instanceof Uint8Array ? e.content : new Uint8Array(e.content as ArrayLike<number>);
}

const CP1252: Record<number, number> = { 0x80: 0x20ac, 0x82: 0x201a, 0x83: 0x192, 0x84: 0x201e, 0x85: 0x2026, 0x86: 0x2020, 0x87: 0x2021, 0x88: 0x2c6, 0x89: 0x2030, 0x8a: 0x160, 0x8b: 0x2039, 0x8c: 0x152, 0x8e: 0x17d, 0x91: 0x2018, 0x92: 0x2019, 0x93: 0x201c, 0x94: 0x201d, 0x95: 0x2022, 0x96: 0x2013, 0x97: 0x2014, 0x98: 0x2dc, 0x99: 0x2122, 0x9a: 0x161, 0x9b: 0x203a, 0x9c: 0x153, 0x9e: 0x17e, 0x9f: 0x178 };

/** Operand size of a sprm (variable ones read their length byte). */
function sprmLen(sprm: number, b: Uint8Array, o: number): number {
	switch (sprm >> 13) {
		case 0:
		case 1:
			return 1;
		case 2:
		case 4:
		case 5:
			return 2;
		case 3:
			return 4;
		case 7:
			return 3;
		default:
			if (sprm === 0xd608 || sprm === 0xc615) return u16(b, o) + 1;
			return b[o] + 1;
	}
}

function eachSprm(b: Uint8Array, start: number, end: number, fn: (sprm: number, at: number) => void) {
	let o = start;
	while (o + 2 <= end) {
		const sprm = u16(b, o);
		const len = sprmLen(sprm, b, o + 2);
		fn(sprm, o + 2);
		o += 2 + len;
	}
}

/** FKP-based property runs: [fcStart, fcEnd) → props. */
type Runs<T> = { fc1: number; fc2: number; p: T }[];

function readBte(table: Uint8Array, fc: number, lcb: number): number[] {
	if (!lcb) return [];
	const n = (lcb - 4) / 8;
	const pns: number[] = [];
	for (let i = 0; i < n; i++) pns.push(u32(table, fc + (n + 1) * 4 + i * 4) & 0x3fffff);
	return pns;
}

type PapP = { istd: number; inTable: boolean; ttp: boolean; list: boolean };
function papRuns(word: Uint8Array, pns: number[]): Runs<PapP> {
	const out: Runs<PapP> = [];
	for (const pn of pns) {
		const page = pn * 512;
		if (page + 512 > word.length) continue;
		const crun = word[page + 511];
		for (let i = 0; i < crun; i++) {
			const fc1 = u32(word, page + i * 4);
			const fc2 = u32(word, page + (i + 1) * 4);
			const bx = page + (crun + 1) * 4 + i * 13;
			const off = word[bx] * 2;
			const p: PapP = { istd: 0, inTable: false, ttp: false, list: false };
			if (off) {
				let at = page + off;
				let cb = word[at];
				let size: number;
				if (cb === 0) {
					cb = word[at + 1];
					size = cb * 2;
					at += 2;
				} else {
					size = cb * 2 - 1;
					at += 1;
				}
				p.istd = u16(word, at);
				eachSprm(word, at + 2, at + size, (sprm, o) => {
					if (sprm === 0x2416) p.inTable = word[o] !== 0;
					else if (sprm === 0x2417) p.ttp = word[o] !== 0;
					else if (sprm === 0x460b) p.list = u16(word, o) !== 0;
				});
			}
			out.push({ fc1, fc2, p });
		}
	}
	return out.sort((a, b) => a.fc1 - b.fc1);
}

type ChpP = { bold?: boolean; italic?: boolean; underline?: boolean; special?: boolean };
function chpRuns(word: Uint8Array, pns: number[]): Runs<ChpP> {
	const out: Runs<ChpP> = [];
	for (const pn of pns) {
		const page = pn * 512;
		if (page + 512 > word.length) continue;
		const crun = word[page + 511];
		for (let i = 0; i < crun; i++) {
			const fc1 = u32(word, page + i * 4);
			const fc2 = u32(word, page + (i + 1) * 4);
			const off = word[page + (crun + 1) * 4 + i] * 2;
			const p: ChpP = {};
			if (off) {
				const at = page + off;
				const cb = word[at];
				eachSprm(word, at + 1, at + 1 + cb, (sprm, o) => {
					const v = word[o];
					// 0/1 = off/on; 0x80/0x81 = like the style / opposite of it (treated as on for 0x81).
					if (sprm === 0x0835) p.bold = v === 1 || v === 0x81;
					else if (sprm === 0x0836) p.italic = v === 1 || v === 0x81;
					else if (sprm === 0x2a3e) p.underline = v !== 0;
					else if (sprm === 0x0855) p.special = v !== 0;
				});
			}
			out.push({ fc1, fc2, p });
		}
	}
	return out.sort((a, b) => a.fc1 - b.fc1);
}

function find<T>(runs: Runs<T>, fc: number): T | undefined {
	let lo = 0;
	let hi = runs.length - 1;
	while (lo <= hi) {
		const mid = (lo + hi) >> 1;
		if (fc < runs[mid].fc1) hi = mid - 1;
		else if (fc >= runs[mid].fc2) lo = mid + 1;
		else return runs[mid].p;
	}
	return undefined;
}

/** istd → built-in style id (sti); sti 1-9 = Heading 1-9. */
function readStyles(table: Uint8Array, fc: number, lcb: number): number[] {
	const sti: number[] = [];
	if (!lcb || fc + lcb > table.length) return sti;
	const cbStshi = u16(table, fc);
	const cstd = u16(table, fc + 2);
	let o = fc + 2 + cbStshi;
	for (let i = 0; i < cstd && o + 2 <= fc + lcb; i++) {
		const cbStd = u16(table, o);
		sti.push(cbStd ? u16(table, o + 2) & 0x0fff : -1);
		o += 2 + cbStd;
	}
	return sti;
}

/** Characters with their file offsets (CP order). */
function readText(word: Uint8Array, table: Uint8Array, fcClx: number, lcbClx: number, ccp: number): { chars: string[]; fcs: number[] } {
	let o = fcClx;
	const end = fcClx + lcbClx;
	while (o < end && table[o] === 0x01) o += 3 + u16(table, o + 1);
	if (table[o] !== 0x02) throw new DocError('invalid');
	const lcb = u32(table, o + 1);
	const plc = o + 5;
	const n = (lcb - 4) / 12;
	const chars: string[] = [];
	const fcs: number[] = [];
	for (let i = 0; i < n && chars.length < ccp; i++) {
		const cp1 = u32(table, plc + i * 4);
		const cp2 = u32(table, plc + (i + 1) * 4);
		const pcd = plc + (n + 1) * 4 + i * 8;
		const fcRaw = u32(table, pcd + 2);
		const compressed = (fcRaw & 0x40000000) !== 0;
		const fc = compressed ? (fcRaw & 0x3fffffff) / 2 : fcRaw;
		for (let k = 0; k < cp2 - cp1 && chars.length < ccp; k++) {
			if (compressed) {
				const b = word[fc + k];
				chars.push(String.fromCharCode(CP1252[b] ?? b));
				fcs.push(fc + k);
			} else {
				chars.push(String.fromCharCode(u16(word, fc + k * 2)));
				fcs.push(fc + k * 2);
			}
		}
	}
	return { chars, fcs };
}

export function readDoc(data: ArrayBuffer | Uint8Array): JSONContent {
	let cfb: CFB.CFB$Container;
	try {
		cfb = CFB.read(data instanceof Uint8Array ? data : new Uint8Array(data), { type: 'array' });
	} catch {
		throw new DocError('invalid');
	}
	const word = stream(cfb, 'WordDocument');
	if (!word || u16(word, 0) !== 0xa5ec) throw new DocError('invalid');
	if (u16(word, 2) < 101) throw new DocError('old');
	const flags = u16(word, 0x0a);
	if (flags & 0x0100) throw new DocError('encrypted');
	const table = stream(cfb, flags & 0x0200 ? '1Table' : '0Table');
	if (!table) throw new DocError('invalid');
	const ccpText = u32(word, 0x4c);
	const { chars, fcs } = readText(word, table, u32(word, 0x01a2), u32(word, 0x01a6), ccpText);
	const paps = papRuns(word, readBte(table, u32(word, 0x0102), u32(word, 0x0106)));
	const chps = chpRuns(word, readBte(table, u32(word, 0x00fa), u32(word, 0x00fe)));
	const sti = readStyles(table, u32(word, 0x00a2), u32(word, 0x00a6));

	// Paragraphs, dropping field codes (\x13 code \x14 result \x15 → result) and special characters.
	const paras: Para[] = [];
	let cur: Run[] = [];
	const fields: boolean[] = []; // per open field: true while in its code part
	const inCode = () => fields.some((x) => x);
	const push = (s: string, p: ChpP | undefined) => {
		const last = cur[cur.length - 1];
		const style = { bold: !!p?.bold, italic: !!p?.italic, underline: !!p?.underline };
		if (last && !!last.bold === style.bold && !!last.italic === style.italic && !!last.underline === style.underline) last.text += s;
		else cur.push({ text: s, ...style });
	};
	for (let i = 0; i < chars.length; i++) {
		const ch = chars[i];
		const code = ch.charCodeAt(0);
		const chp = find(chps, fcs[i]);
		if (code === 0x13) {
			fields.push(true);
			continue;
		}
		if (code === 0x14) {
			if (fields.length) fields[fields.length - 1] = false;
			continue;
		}
		if (code === 0x15) {
			fields.pop();
			continue;
		}
		if (inCode()) continue;
		if (code === 13 || code === 7) {
			const pap = find(paps, fcs[i]) ?? { istd: 0, inTable: false, ttp: false, list: false };
			const text = cur.map((r) => r.text).join('');
			paras.push({ text, runs: cur, istd: pap.istd, inTable: pap.inTable || code === 7, ttp: pap.ttp, list: pap.list, endsCell: code === 7 });
			cur = [];
			continue;
		}
		if (chp?.special && (code === 1 || code === 8 || code === 2 || code === 5 || code < 32)) continue;
		if (code === 0x0b) push('\n', chp);
		else if (code === 0x0c) {
			/* page / section break */
		} else if (code === 0x1e) push('-', chp);
		else if (code === 0x1f) continue;
		else if (code === 0xa0) push(' ', chp);
		else if (code >= 32 || code === 9) push(code === 9 ? '\t' : ch, chp);
	}
	if (cur.length) paras.push({ text: cur.map((r) => r.text).join(''), runs: cur, istd: 0, inTable: false, ttp: false, list: false, endsCell: false });
	return toJSON(paras, sti);
}

function inline(runs: Run[]): JSONContent[] {
	const out: JSONContent[] = [];
	for (const r of runs) {
		const parts = r.text.split('\n');
		parts.forEach((t, i) => {
			if (i) out.push({ type: 'hardBreak' });
			if (!t) return;
			const marks = (['bold', 'italic', 'underline'] as const).filter((k) => r[k]).map((type) => ({ type }));
			const node: JSONContent = { type: 'text', text: t };
			if (marks.length) node.marks = marks;
			out.push(node);
		});
	}
	return out;
}

/** Leading tabs (how many Word users indent) become the paragraph indent level. */
function leadingTabs(runs: Run[]): number {
	let n = 0;
	while (runs[0]) {
		const m = /^\t+/.exec(runs[0].text);
		if (!m) break;
		n += m[0].length;
		runs[0] = { ...runs[0], text: runs[0].text.slice(m[0].length) };
		if (runs[0].text) break;
		runs.shift();
	}
	return Math.min(8, n);
}

const paraNode = (p: Para): JSONContent => {
	const runs = [...p.runs];
	const indent = leadingTabs(runs);
	const content = inline(runs);
	const node: JSONContent = content.length ? { type: 'paragraph', content } : { type: 'paragraph' };
	if (indent) node.attrs = { indent };
	return node;
};

function toJSON(paras: Para[], sti: number[]): JSONContent {
	const out: JSONContent[] = [];
	let list: JSONContent | null = null;
	let rows: JSONContent[] = [];
	let row: JSONContent[] = [];
	let cell: JSONContent[] = [];
	const flushTable = () => {
		if (cell.length) row.push({ type: 'tableCell', content: cell });
		if (row.length) rows.push({ type: 'tableRow', content: row });
		if (rows.length) {
			// Rows must have the same number of cells for the table schema to behave: pad short rows.
			const width = Math.max(...rows.map((r) => r.content?.length ?? 0));
			for (const r of rows) while ((r.content?.length ?? 0) < width) r.content!.push({ type: 'tableCell', content: [{ type: 'paragraph' }] });
			out.push({ type: 'table', content: rows });
		}
		rows = [];
		row = [];
		cell = [];
	};
	for (const p of paras) {
		if (p.inTable) {
			list = null;
			if (p.ttp) {
				// Row end mark: the row's cells are done.
				if (cell.length) row.push({ type: 'tableCell', content: cell });
				if (row.length) rows.push({ type: 'tableRow', content: row });
				row = [];
				cell = [];
				continue;
			}
			cell.push(paraNode(p));
			if (p.endsCell) {
				row.push({ type: 'tableCell', content: cell });
				cell = [];
			}
			continue;
		}
		if (rows.length || row.length || cell.length) flushTable();
		const s = sti[p.istd] ?? -1;
		if (s >= 1 && s <= 9 && p.text.trim()) {
			list = null;
			const runs = [...p.runs];
			leadingTabs(runs);
			out.push({ type: 'heading', attrs: { level: Math.min(4, s) }, content: inline(runs) });
			continue;
		}
		if (p.list && p.text.trim()) {
			if (!list) {
				list = { type: 'bulletList', content: [] };
				out.push(list);
			}
			list.content!.push({ type: 'listItem', content: [paraNode(p)] });
			continue;
		}
		list = null;
		out.push(paraNode(p));
	}
	if (rows.length || row.length || cell.length) flushTable();
	// Drop trailing empty paragraphs (Word keeps a final mark).
	while (out.length > 1 && out[out.length - 1].type === 'paragraph' && !out[out.length - 1].content) out.pop();
	return { type: 'doc', content: out.length ? out : [{ type: 'paragraph' }] };
}
