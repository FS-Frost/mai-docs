// Legacy Excel 97-2003 (.xls, BIFF8) import: SheetJS (0.20.x from the official CDN — the npm 0.18 build has known
// issues with untrusted files) reads the workbook and writes it as .xlsx in memory, which then goes through our own
// .xlsx importer (values, formulas, number formats, merges, column widths, several sheets). SheetJS Community does
// not carry fonts/fills/borders across, so cell styling is reported as simplified.
import { read, write } from 'xlsx';

export function xlsToXlsx(data: ArrayBuffer | Uint8Array): Uint8Array {
	const wb = read(data, { type: 'array', cellFormula: true, cellNF: true, cellDates: false, cellStyles: true });
	if (!wb.SheetNames.length) throw new Error('empty workbook');
	const out = write(wb, { type: 'array', bookType: 'xlsx', compression: true }) as ArrayBuffer;
	return new Uint8Array(out);
}
