/**
 * The digest of an invariant's meaning: sha256 of its NFC-normalized, trimmed text (16 hex). A result
 * recorded against one text is stale once the text changes, until the check runs again.
 */
import { createHash } from 'node:crypto';

export function invariantDigestOf(text: string): string {
	return createHash('sha256').update(text.normalize('NFC').trim()).digest('hex').slice(0, 16);
}
