// Assistant adapter for spreadsheets: context = sheets list + the active sheet's used range as TSV + selection;
// edits (cells, formats, conditional formatting, freeze, sort, new sheets) are validated on the model and applied
// through Book in one undo group when accepted.
import type { Tool, ProposedOp } from './agent.ts';
import type { AiAdapter, PreviewItem } from './types.ts';
import { cellChanges, condRule, rangeTsv, resolveTarget, stylePatch, usedRange } from './sheet-ops.ts';
import { clip } from './prompt.ts';
import { colIndex, rangeA1, rangeSize, type Range } from '../sheets/addr.ts';
import { styleIndex, usedRange as usedValues } from '../sheets/model.ts';
import { headerItems, type RefItem } from './chat-refs.ts';
import type { SheetView } from '../sheets/view.svelte.ts';
import { i18n, t } from '../i18n/index.svelte.ts';

export const SHEET_ACTIONS = ['export_xlsx', 'export_csv', 'print', 'find_replace', 'version_history', 'conditional_format_panel', 'validation_panel'] as const;
export type SheetAction = (typeof SHEET_ACTIONS)[number];

const GUIDE = `Spreadsheet editor (like Google Sheets). Menus: File (version history, export .xlsx/.csv, print/PDF Ctrl+P), toolbar (undo, format painter, number formats, bold/italic, colors, borders, alignment, wrap, merge, filters, sort, charts, images, Data menu = conditional formatting, data validation, remove duplicates, split text, trim spaces), right click on cells/headers (insert/delete rows and columns, hide, paste special), sheet tabs at the bottom, find & replace Ctrl+F/Ctrl+H, freeze rows/columns, zoom (Ctrl+wheel). Changes save automatically. Formatting: like Excel, prefer soft fills (e.g. #f3f4f6, #e7f0fe) with dark text, or dark fills with white text; when setting a fill on cells with text, also set a text color with good contrast (at least 4.5:1). The app may show a dark theme: never rely on the theme text color over a fill.
Rules for tools:
- Formulas you write are ALWAYS canonical: English function names, "," between arguments, "." decimals, starting with "=" (e.g. "=SUMIF(A2:A20,\\"Food\\",C2:C20)"). The app shows them in the user's language. Numbers go as JSON numbers, not strings; dates as "YYYY-MM-DD" strings.
- set_cells writes a block of rows starting at the top-left cell of \`range\`. Keep existing data unless asked; check what is there (context or get_range) before overwriting.
- Prefer formulas over computed constants when the result depends on other cells.
- Colors are "#rrggbb".`;

const decl = (name: string, description: string, properties: Record<string, unknown> = {}, required: string[] = []) =>
	({ name, description, parameters: { type: 'object', properties, required } }) as Tool['decl'];

const rangeProp = { type: 'string', description: 'A1 reference, optionally with sheet: B2, B2:D10, Sheet1!A1:C5' };

export function sheetAdapter(o: { view: () => SheetView | null; actions: Record<SheetAction, () => void> }): AiAdapter {
	let planned: string[] = [];

	const v = () => {
		const x = o.view();
		if (!x) throw new Error('Sheet not ready');
		return x;
	};
	const target = (ref: unknown) => {
		const view = v();
		return resolveTarget(view.book.wb, String(ref ?? ''), view.book.wb.active, planned);
	};
	const label = (name: string, g: Range) => `${name}!${rangeA1(g)}`;

	const tools: Tool[] = [
		{
			decl: decl('get_range', 'Returns the cells of a range as tab-separated rows (formulas shown as =...).', { range: rangeProp }, ['range']),
			kind: 'read',
			run: (a) => {
				const view = v();
				const { sheet, range } = target(a.range);
				if (!sheet) return '(sheet will be created by this proposal: empty)';
				return rangeTsv(view.book.wb, sheet, range);
			}
		},
		{
			decl: decl('set_cells', 'Writes values and formulas into cells, row by row, from the top-left of `range`. null or "" clears a cell.', { range: rangeProp, values: { type: 'array', description: 'Rows of cell values', items: { type: 'array', items: { type: 'string', description: 'Number, boolean, text or canonical formula like =SUM(A1:A3)' } } } }, ['range', 'values']),
			kind: 'edit',
			run: (a) => {
				const view = v();
				const { sheet, sheetName, range } = target(a.range);
				const { preview } = cellChanges(view.book.wb, sheet, { r: range.r1, c: range.c1 }, a.values);
				return `${t().ai.ops.cells}: ${sheetName}!${preview[0]?.addr ?? ''}${preview.length > 1 ? `:${preview[preview.length - 1].addr}` : ''} (${preview.length})`;
			}
		},
		{
			decl: decl('format_cells', 'Formats cells: bold/italic/underline/strike/wrap, fill and text color (#rrggbb), number_format (e.g. "#,##0.00", "0%", "yyyy-mm-dd", "[$€] #,##0.00"), h_align, size (pt).', {
				range: rangeProp,
				bold: { type: 'boolean' },
				italic: { type: 'boolean' },
				underline: { type: 'boolean' },
				strike: { type: 'boolean' },
				wrap: { type: 'boolean' },
				fill: { type: 'string' },
				color: { type: 'string' },
				number_format: { type: 'string' },
				h_align: { type: 'string', enum: ['left', 'center', 'right'] },
				size: { type: 'number' }
			}, ['range']),
			kind: 'edit',
			run: (a) => {
				const { sheetName, range } = target(a.range);
				stylePatch(a);
				return `${t().ai.ops.style}: ${label(sheetName, range)}`;
			}
		},
		{
			decl: decl('add_conditional_format', 'Adds a conditional formatting rule. type "single": condition + style (fill/color/bold). type "scale": color scale min→(mid)→max.', {
				range: rangeProp,
				type: { type: 'string', enum: ['single', 'scale'] },
				condition: { type: 'string', enum: ['gt', 'gte', 'lt', 'lte', 'eq', 'ne', 'between', 'notBetween', 'contains', 'notContains', 'startsWith', 'endsWith', 'equals', 'empty', 'not_empty', 'formula'] },
				value: { type: 'string', description: 'Number, text, or canonical custom formula (relative to the top-left cell)' },
				value2: { type: 'string', description: 'Upper bound for between' },
				fill: { type: 'string' },
				color: { type: 'string' },
				bold: { type: 'boolean' },
				min_color: { type: 'string' },
				mid_color: { type: 'string' },
				max_color: { type: 'string' }
			}, ['range']),
			kind: 'edit',
			run: (a) => {
				const { sheetName, range } = target(a.range);
				condRule(range, a);
				return `${t().ai.ops.condFormat}: ${label(sheetName, range)}`;
			}
		},
		{
			decl: decl('freeze', 'Freezes the first rows and/or columns of a sheet (0 = none).', { rows: { type: 'integer' }, cols: { type: 'integer' }, sheet: { type: 'string' } }),
			kind: 'edit',
			run: (a) => {
				const { sheetName } = target(a.sheet ? `'${String(a.sheet).replace(/'/g, "''")}'!A1` : 'A1');
				return `${t().ai.ops.freeze}: ${sheetName} (${Number(a.rows) || 0}, ${Number(a.cols) || 0})`;
			}
		},
		{
			decl: decl('sort_range', 'Sorts the rows of a range by one column.', { range: rangeProp, column: { type: 'string', description: 'Column letter inside the range, e.g. C' }, descending: { type: 'boolean' }, header: { type: 'boolean', description: 'First row is a header (kept in place)' } }, ['range', 'column']),
			kind: 'edit',
			run: (a) => {
				const { sheet, sheetName, range } = target(a.range);
				if (!sheet) throw new Error('Sheet does not exist yet');
				const c = colIndex(String(a.column ?? '').toUpperCase());
				if (c < range.c1 || c > range.c2) throw new Error('column must be inside the range');
				return `${t().sheet.sortRange}: ${label(sheetName, range)} (${String(a.column)}${a.descending ? ' ↓' : ' ↑'})`;
			}
		},
		{
			decl: decl('add_sheet', 'Adds a new sheet (later tools in this proposal can refer to it by name).', { name: { type: 'string' } }, ['name']),
			kind: 'edit',
			run: (a) => {
				const name = String(a.name ?? '').trim();
				if (!name) throw new Error('name is required');
				if (v().book.wb.sheets.some((s) => s.name.toLowerCase() === name.toLowerCase()) || planned.includes(name)) throw new Error('A sheet with that name exists');
				planned.push(name);
				return `${t().ai.ops.addSheet}: ${name}`;
			}
		},
		{
			decl: decl('run_action', 'Runs an app command for the user (after they accept).', { action: { type: 'string', enum: [...SHEET_ACTIONS] } }, ['action']),
			kind: 'edit',
			run: (a) => {
				if (!SHEET_ACTIONS.includes(a.action as SheetAction)) throw new Error('Unknown action');
				return `${t().ai.ops.action}: ${String(a.action)}`;
			}
		}
	];

	return {
		kind: 'sheet',
		guide: () => GUIDE,
		begin: () => {
			planned = [];
		},
		context: () => {
			const view = o.view();
			if (!view) return '(sheet not ready)';
			const wb = view.book.wb;
			const active = view.sheet;
			const list = wb.sheets.map((s) => {
				const u = usedRange(s);
				return `${s.name}${u ? ` (${rangeA1(u)})` : ' (empty)'}${s.id === active.id ? ' [active]' : ''}`;
			});
			const u = usedRange(active);
			const g = view.primary;
			const parts = [
				`Sheets: ${list.join(', ')}`,
				`Active sheet "${active.name}"${active.freeze?.rows || active.freeze?.cols ? ` (frozen rows ${active.freeze.rows}, cols ${active.freeze.cols})` : ''}:\n${u ? clip(rangeTsv(wb, active, u)).text : '(empty)'}`,
				`Selection: ${rangeA1(g)} (${rangeSize(g)} cells)${rangeSize(g) <= 400 && rangeSize(g) > 1 ? `\n${rangeTsv(wb, active, g)}` : ''}`,
				`The user's UI language is ${i18n.locale === 'es' ? 'Spanish (they see formulas with Spanish names and ";" separators, "," decimals)' : 'English'}; you must still write canonical formulas.`
			];
			return parts.join('\n\n');
		},
		tools,
		preview: (ops: ProposedOp[]): PreviewItem[] => {
			const view = o.view();
			return ops.map((op) => {
				if (op.name === 'set_cells' && view) {
					try {
						const { sheet, range } = resolveTarget(view.book.wb, String(op.args.range), view.book.wb.active, ops.filter((x) => x.name === 'add_sheet').map((x) => String(x.args.name)));
						return { title: op.summary, cells: cellChanges(view.book.wb, sheet, { r: range.r1, c: range.c1 }, op.args.values).preview };
					} catch {
						return { title: op.summary };
					}
				}
				if (op.name === 'add_conditional_format') return { title: op.summary, after: [op.args.condition, op.args.value, op.args.fill ?? op.args.min_color].filter(Boolean).join(' · ') };
				return { title: op.summary };
			});
		},
		apply: (ops) => {
			const view = o.view();
			if (!view) return 'sheet not ready';
			const book = view.book;
			try {
				book.group(book.wb.active, () => {
					for (const op of ops.filter((x) => x.name === 'add_sheet')) book.addSheet(String(op.args.name));
					for (const op of ops) {
						const a = op.args;
						if (op.name === 'set_cells') {
							const { sheet, range } = resolveTarget(book.wb, String(a.range), book.wb.active);
							if (!sheet) throw new Error('sheet missing');
							book.setCells(sheet.id, cellChanges(book.wb, sheet, { r: range.r1, c: range.c1 }, a.values, (st) => styleIndex(book.wb, st)).changes);
						} else if (op.name === 'format_cells') {
							const { sheet, range } = resolveTarget(book.wb, String(a.range), book.wb.active);
							if (sheet) book.setStyle(sheet.id, [range], stylePatch(a));
						} else if (op.name === 'add_conditional_format') {
							const { sheet, range } = resolveTarget(book.wb, String(a.range), book.wb.active);
							if (sheet) book.setCondFormats(sheet.id, [...sheet.condFormats, condRule(range, a)]);
						} else if (op.name === 'freeze') {
							const { sheet } = resolveTarget(book.wb, a.sheet ? `'${String(a.sheet).replace(/'/g, "''")}'!A1` : 'A1', book.wb.active);
							if (sheet) book.setFreeze(sheet.id, Math.max(0, Number(a.rows) || 0), Math.max(0, Number(a.cols) || 0));
						} else if (op.name === 'sort_range') {
							const { sheet, range } = resolveTarget(book.wb, String(a.range), book.wb.active);
							if (sheet) book.sort(sheet.id, range, colIndex(String(a.column).toUpperCase()), !!a.descending, !!a.header);
						}
					}
				});
			} catch (e) {
				return (e as Error).message;
			}
			for (const op of ops.filter((x) => x.name === 'run_action')) o.actions[op.args.action as SheetAction]?.();
			return null;
		},
		quick: () => Object.entries(t().ai.quickSheet).map(([id, [label, prompt]]) => ({ id, label, prompt, needsSelection: id === 'explain' || id === 'format' })),
		selection: () => {
			const view = o.view();
			if (!view) return '';
			const g = view.primary;
			return `${view.sheet.name}!${rangeA1(g)} (${rangeSize(g)})`;
		},
		refs: {
			items: () => {
				const view = o.view();
				if (!view) return [];
				const s = view.sheet;
				const g = view.primary;
				const sel = rangeA1(view.book.clampRanges(s, [g])[0] ?? g);
				const tr = t().ai.refs;
				const items: RefItem[] = [{ kind: 'selection', label: tr.selection, detail: sel, insert: sel }];
				items.push(...headerItems(usedValues(s, true), (r, c) => view.book.text(s, r, c)).map((h) => ({ ...h, detail: `${tr.column} · ${h.detail}` })));
				for (const other of view.book.wb.sheets) items.push({ kind: 'sheet', label: other.name, detail: tr.sheet, insert: other.name });
				return items;
			},
			mark: (text) => {
				const view = o.view();
				if (view) view.chatText = text;
			},
			pick: (onref) => {
				const view = o.view();
				if (!view) return;
				view.chatPick = onref ? { home: view.sheet.name, onref } : null;
			}
		}
	};
}
