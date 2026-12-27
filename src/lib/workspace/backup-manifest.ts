import * as v from 'valibot';
import { type ParsedManifest, readManifest } from './manifest.ts';

export const BACKUP_FORMAT = 1;
export const BACKUP_MANIFEST_NAME = 'backup.json';

const CountSchema = v.pipe(v.number(), v.safeInteger(), v.minValue(0));

export const BackupManifestSchema = v.strictObject({
	kind: v.literal('portable-backup'),
	format: v.literal(BACKUP_FORMAT),
	createdAt: v.pipe(
		v.string(),
		v.isoTimestamp(),
		v.check((at) => !Number.isNaN(Date.parse(at))),
	),
	projects: v.array(
		v.strictObject({
			/** Its name below `projects/`. */
			folder: v.string(),
			/** Documents and assets that could not be read when the backup was made. */
			leftOut: CountSchema,
		}),
	),
	/** Projects that could not be read when the backup was made. */
	projectsLeftOut: CountSchema,
	/** Every other file in the backup, so nothing in it goes unchecked. */
	files: v.array(
		v.strictObject({
			path: v.string(),
			bytes: CountSchema,
			sha256: v.pipe(v.string(), v.regex(/^[0-9a-f]{64}$/)),
		}),
	),
});

export type BackupManifest = v.InferOutput<typeof BackupManifestSchema>;
export type BackupFileEntry = BackupManifest['files'][number];

export const parseBackupManifest = (text: string): ParsedManifest<BackupManifest> =>
	readManifest(text, {
		kind: 'portable-backup',
		format: BACKUP_FORMAT,
		migrations: {},
		accept: (candidate) => {
			const parsed = v.safeParse(BackupManifestSchema, candidate);
			return parsed.success ? parsed.output : 'invalid-shape';
		},
	});
