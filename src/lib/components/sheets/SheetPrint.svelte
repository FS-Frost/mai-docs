<script lang="ts">
	// Print-only rendering of sheets as HTML tables (hidden on screen). Frozen rows go in <thead>, which browsers
	// repeat on every printed page; the fit scale is applied with CSS zoom. Formats, conditional formatting,
	// borders, merges and checkboxes are included; floating images/charts are not printed.
	import type { Range } from '../../sheets/addr.ts';
	import type { Book } from '../../sheets/book.svelte.ts';
	import type { BorderSide, CellStyle, Sheet } from '../../sheets/model.ts';
	import { planPrint, type PrintOptions } from '../../sheets/print.ts';
	import { isChecked, validationAt } from '../../sheets/validation.ts';

	let { book, targets, options }: { book: Book; targets: { sheet: Sheet; range?: Range }[]; options: PrintOptions } = $props();

	const plans = $derived(targets.map((x) => ({ sheet: x.sheet, plan: planPrint(x.sheet, options, x.range) })).filter((x) => x.plan));

	const BORDER: Record<BorderSide['style'], string> = { thin: '1px solid', medium: '2px solid', thick: '3px solid', dashed: '1px dashed', dotted: '1px dotted', double: '3px double' };
	const side = (b: BorderSide | undefined, grid: boolean) => (b ? `${BORDER[b.style]} ${b.color ?? '#000'}` : grid ? '1px solid #d0d0d0' : 'none');

	function css(s: Sheet, r: number, c: number): { style: string; text: string } {
		const d = book.display(s, r, c);
		const cf = book.condStyle(s, r, c);
		const st: CellStyle = cf ? { ...d.style, ...Object.fromEntries(Object.entries(cf).filter(([k, v]) => v !== undefined && k !== 'color')) } : d.style;
		const color = cf?.color ?? d.color ?? st.color;
		const b = st.border ?? {};
		const p = [
			`border-top:${side(b.top, options.gridlines)}`,
			`border-right:${side(b.right, options.gridlines)}`,
			`border-bottom:${side(b.bottom, options.gridlines)}`,
			`border-left:${side(b.left, options.gridlines)}`,
			`text-align:${st.hAlign ?? d.align}`,
			`vertical-align:${st.vAlign === 'top' ? 'top' : st.vAlign === 'middle' ? 'middle' : 'bottom'}`,
			`white-space:${st.wrap ? 'pre-wrap' : 'pre'}`
		];
		if (st.bold) p.push('font-weight:700');
		if (st.italic) p.push('font-style:italic');
		const deco = [st.underline && 'underline', st.strike && 'line-through'].filter(Boolean).join(' ');
		if (deco) p.push(`text-decoration:${deco}`);
		if (color) p.push(`color:${color}`);
		if (st.fill) p.push(`background:${st.fill}`);
		if (st.font) p.push(`font-family:'${st.font}',Arial,sans-serif`);
		if (st.size) p.push(`font-size:${st.size}pt`);
		const rule = validationAt(s.validations, r, c)?.rule;
		const text = rule?.kind === 'checkbox' ? (isChecked(rule, book.cell(s, r, c)?.v) ? '☑' : '☐') : d.text;
		return { style: p.join(';'), text };
	}
</script>

<div class="print-sheets">
	{#each plans as { sheet, plan }, i (sheet.id + i)}
		{@const p = plan!}
		<section class="print-sheet">
			{#if plans.length > 1}<h2 class="print-title">{sheet.name}</h2>{/if}
			<table style="zoom:{p.scale};width:{p.widths.reduce((a, b) => a + b, 0)}px">
				<colgroup>{#each p.widths as w, j (j)}<col style="width:{w}px" />{/each}</colgroup>
				{#if p.head}
					<thead>
						{#each p.cells.slice(0, p.head) as row, ri (ri)}
							<tr style="height:{p.heights[ri]}px">
								{#each row as cell (cell.c)}{@const x = css(sheet, cell.r, cell.c)}<td colspan={cell.colspan} rowspan={cell.rowspan} style={x.style}>{x.text}</td>{/each}
							</tr>
						{/each}
					</thead>
				{/if}
				<tbody>
					{#each p.cells.slice(p.head) as row, ri (ri)}
						<tr style="height:{p.heights[ri + p.head]}px">
							{#each row as cell (cell.c)}{@const x = css(sheet, cell.r, cell.c)}<td colspan={cell.colspan} rowspan={cell.rowspan} style={x.style}>{x.text}</td>{/each}
						</tr>
					{/each}
				</tbody>
			</table>
		</section>
	{/each}
</div>

<style>
	.print-sheets {
		display: none;
	}
	@media print {
		.print-sheets {
			display: block;
			color: #000;
			font: 10pt Arial, sans-serif;
		}
		.print-sheet {
			break-after: page;
			print-color-adjust: exact;
			-webkit-print-color-adjust: exact;
		}
		.print-sheet:last-child {
			break-after: auto;
		}
		.print-title {
			margin: 0 0 4px;
			font-size: 11pt;
			font-weight: 600;
		}
		table {
			border-collapse: collapse;
			table-layout: fixed;
		}
		td {
			padding: 0 4px;
			overflow: hidden;
			line-height: 1.2;
		}
		tr {
			break-inside: avoid;
		}
	}
</style>
