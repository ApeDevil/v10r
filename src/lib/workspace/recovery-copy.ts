import * as v from 'valibot';
import { DocumentIdSchema, type RevisionToken, WriterIdSchema } from './identity.ts';

export const RECOVERY_FORMAT = 1;

const RecoveryCopySchema = v.object({
	document: DocumentIdSchema,
	/** One slot per open editor, so two windows never replace each other's copy. */
	writer: WriterIdSchema,
	/** The stored state this unsaved text started from. */
	base: v.pipe(
		v.string(),
		v.transform((token) => token as RevisionToken),
	),
	content: v.string(),
});

const StoredRecoveryCopySchema = v.strictObject({
	kind: v.literal('recovery-copy'),
	format: v.literal(RECOVERY_FORMAT),
	...RecoveryCopySchema.entries,
});

export type RecoveryCopy = v.InferOutput<typeof RecoveryCopySchema>;

export const recoveryCopyText = ({ document, writer, base, content }: RecoveryCopy) =>
	JSON.stringify({ kind: 'recovery-copy', format: RECOVERY_FORMAT, document, writer, base, content });

export function parseRecoveryCopy(text: string): RecoveryCopy | null {
	try {
		const { document, writer, base, content } = v.parse(StoredRecoveryCopySchema, JSON.parse(text));
		return { document, writer, base, content };
	} catch {
		return null;
	}
}
