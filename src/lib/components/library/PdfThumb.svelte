<script lang="ts">
	// Library grid thumbnail of a PDF: its first page (pdf.js, cached per file revision). Annotations are not drawn.
	import { getContent } from '../../storage/library.ts';
	import { getBlob } from '../../storage/blobs.ts';
	import type { PdfContent } from '../../pdf/model.ts';
	import Icon from '../Icon.svelte';

	let { id, rev }: { id: string; rev: number } = $props();
	let src = $state('');

	$effect(() => {
		const key = `${id}|${rev}`;
		let alive = true;
		void (async () => {
			const { pdfThumb } = await import('../../pdf/pdfjs.ts');
			const url = await pdfThumb(key, async () => {
				const c = await getContent<PdfContent>(id);
				const b = c ? await getBlob(c.blobId) : undefined;
				return b ? new Uint8Array(await b.arrayBuffer()) : null;
			});
			if (alive) src = url;
		})();
		return () => (alive = false);
	});
</script>

{#if src}
	<img {src} alt="" class="absolute inset-0 size-full bg-white object-contain object-top" draggable="false" />
{:else}
	<span class="absolute inset-0 grid place-items-center"><span class="grid size-14 place-items-center rounded-xl bg-pdf/12 text-pdf"><Icon name="pdf" size={30} /></span></span>
{/if}
