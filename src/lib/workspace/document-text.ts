import { isWellFormedText } from '#lib/utils/well-formed-text.ts';

const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });

/** Null when UTF-8 cannot carry the text unchanged. */
export function encodeDocumentText(text: string): Uint8Array<ArrayBuffer> | null {
	return isWellFormedText(text) ? new TextEncoder().encode(text) : null;
}

/** Null when the bytes are not UTF-8. A byte order mark stays in the text, so writing it back changes nothing. */
export function decodeDocumentText(bytes: Uint8Array): string | null {
	try {
		return decoder.decode(bytes);
	} catch {
		return null;
	}
}
