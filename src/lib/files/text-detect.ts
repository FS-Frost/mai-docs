// Is a file plain text? (pure) Used for unknown extensions, which open as plain text documents.
// Heuristic on the first 64 KB: any NUL byte or invalid UTF-8 = binary.

export const SNIFF_BYTES = 64 * 1024;

export function looksLikeText(head: Uint8Array): boolean {
	if (head.includes(0)) return false;
	try {
		// stream: true so a multi-byte character cut at the end of the sample is not an error.
		new TextDecoder('utf-8', { fatal: true }).decode(head, { stream: true });
		return true;
	} catch {
		return false;
	}
}
