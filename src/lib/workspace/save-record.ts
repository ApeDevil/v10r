import * as v from 'valibot';

export const SAVE_RECORD_FORMAT = 1;

const Sha256Schema = v.pipe(v.string(), v.regex(/^[0-9a-f]{64}$/));

const SaveRecordSchema = v.strictObject({
	kind: v.literal('save-record'),
	format: v.literal(SAVE_RECORD_FORMAT),
	/** The document this save replaced. Null when it was missing. */
	base: v.nullable(Sha256Schema),
	sha256: Sha256Schema,
	content: v.string(),
});

/** The text of the last save that was begun, written before the document itself. */
export type SaveRecord = Omit<v.InferOutput<typeof SaveRecordSchema>, 'kind' | 'format'>;

export const saveRecordText = ({ base, sha256, content }: SaveRecord) =>
	JSON.stringify({ kind: 'save-record', format: SAVE_RECORD_FORMAT, base, sha256, content });

export function parseSaveRecord(text: string): SaveRecord | null {
	try {
		const { base, sha256, content } = v.parse(SaveRecordSchema, JSON.parse(text));
		return { base, sha256, content };
	} catch {
		return null;
	}
}
