// Icon and colour of each file kind (library rows, editor headers, thumbnails).
import type { Kind } from '../storage/db.ts';

export const KIND_ICON = { doc: 'doc', sheet: 'sheet', slides: 'slides', pdf: 'pdf', md: 'markdown' } as const satisfies Record<Kind, string>;

export const KIND_CLASS: Record<Kind, string> = {
	doc: 'bg-doc/12 text-doc',
	sheet: 'bg-sheet/12 text-sheet',
	slides: 'bg-slides/12 text-slides',
	pdf: 'bg-pdf/12 text-pdf',
	md: 'bg-md/12 text-md'
};
