// Function docs, loaded on demand (the first time a formula is typed). Indexed by the engine's key (FUNCTION_NAMES:
// dots removed, so CEILING.MATH → CEILINGMATH) and shown under the Excel/Sheets name.
import type { ArgDoc, DocTable, FnDoc } from './types.ts';

export type { ArgDoc, FnDoc };
export type FnEntry = { name: string; doc: FnDoc };
export type DocIndex = Map<string, FnEntry>;

export const flatKey = (name: string) => name.toUpperCase().replace(/\./g, '');

export function buildIndex(tables: DocTable[]): DocIndex {
	const out: DocIndex = new Map();
	for (const t of tables) for (const [name, doc] of Object.entries(t)) out.set(flatKey(name), { name, doc });
	return out;
}

let index: DocIndex | null = null;
let loading: Promise<DocIndex> | null = null;

export function loadDocs(): Promise<DocIndex> {
	return (loading ??= Promise.all([import('./math.ts'), import('./stats.ts'), import('./text-logic.ts'), import('./date-finance.ts'), import('./engineering.ts')]).then(
		([a, b, c, d, e]) => (index = buildIndex([a.MATH, b.STATS, c.TEXT_LOGIC, d.DATE_FINANCE, e.ENGINEERING]))
	));
}

/** The docs if already loaded (null until loadDocs resolves). */
export const docsNow = () => index;
