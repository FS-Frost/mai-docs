// Read-only text summary of a saved version (pure): the first paragraphs of a document, the sheets and a few cells of
// a workbook, the slide titles of a presentation.
import { previewLines } from '../md/model.ts';

type Json = { type?: string; text?: string; content?: Json[] };

function docText(node: Json, out: string[], max: number) {
	if (out.length >= max) return;
	if (node.type === 'paragraph' || node.type === 'heading' || node.type === 'listItem' || node.type === 'taskItem') {
		const t = collect(node).trim();
		if (t) out.push(t.length > 300 ? `${t.slice(0, 300)}…` : t);
		return;
	}
	for (const c of node.content ?? []) docText(c, out, max);
}
const collect = (n: Json): string => (n.text ?? '') + (n.content ?? []).map(collect).join(n.type === 'paragraph' ? '' : ' ');

export function versionSummary(kind: 'doc' | 'sheet' | 'slides' | 'pdf' | 'md', content: unknown, max = 40): string[] {
	const c = content as Record<string, unknown> | undefined;
	if (!c) return [];
	if (kind === 'md') return previewLines(String(c.text ?? ''), max);
	if (kind === 'doc') {
		const out: string[] = [];
		docText((c.doc as Json) ?? {}, out, max);
		return out;
	}
	if (kind === 'sheet') {
		const sheets = (c.sheets as { name: string; cells: [string, { v?: unknown; f?: string }][] }[]) ?? [];
		const out: string[] = [];
		for (const s of sheets) {
			out.push(`▸ ${s.name} (${s.cells.length})`);
			for (const [k, cell] of s.cells.slice(0, 8)) {
				const v = cell.f ? `=${cell.f}` : typeof cell.v === 'object' && cell.v ? JSON.stringify(cell.v) : String(cell.v ?? '');
				out.push(`   ${k}: ${v}`);
			}
		}
		return out.slice(0, max);
	}
	if (kind === 'pdf') {
		// Annotations per page, with the text of notes and highlights.
		const annots = (c.annots as { page: number; kind: string; text?: string }[]) ?? [];
		const fields = Object.keys((c.fields as object) ?? {}).length;
		const out = annots.slice(0, max).map((a) => `p. ${a.page} · ${a.kind}${a.text ? `: ${a.text.slice(0, 120)}` : ''}`);
		if (fields) out.push(`▸ ${fields} ✎`);
		return out;
	}
	const slides = (c.slides as { elements: { kind: string; text?: Json; ph?: string }[] }[]) ?? [];
	return slides.slice(0, max).map((s, i) => {
		const title = s.elements.find((e) => e.kind === 'shape' && (e.ph === 'title' || e.ph === 'ctrTitle') && e.text) ?? s.elements.find((e) => e.kind === 'shape' && e.text);
		const text = title?.text ? collect(title.text).trim() : '';
		return `${i + 1}. ${text || '—'}`;
	});
}
