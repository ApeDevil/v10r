import * as v from 'valibot';
import { isWellFormedText } from '#lib/utils/well-formed-text.ts';
import { AssetIdSchema, DocumentIdSchema, ProjectIdSchema, WorkspaceIdSchema } from './identity.ts';
import { documentPathProblem, pathCollisionKey, pathProblem } from './portable-path.ts';

export const WORKSPACE_FORMAT = 2;
export const PROJECT_FORMAT = 1;
export const MAX_MANIFEST_CHARACTERS = 8_000_000;
export const MAX_PROJECT_ENTRIES = 20_000;
export const MAX_PROJECT_NAME_CHARACTERS = 120;

export const ProjectNameSchema = v.pipe(
	v.string(),
	v.minLength(1),
	v.maxLength(MAX_PROJECT_NAME_CHARACTERS),
	v.check((name) => name.trim() === name && isWellFormedText(name) && !/\p{Cc}/u.test(name)),
);

const DocumentEntrySchema = v.strictObject({
	id: DocumentIdSchema,
	path: v.pipe(
		v.string(),
		v.check((path) => documentPathProblem(path) === null),
	),
});

const AssetEntrySchema = v.strictObject({
	id: AssetIdSchema,
	path: v.pipe(
		v.string(),
		v.check((path) => pathProblem(path) === null),
	),
	bytes: v.pipe(v.number(), v.safeInteger(), v.minValue(0)),
	sha256: v.pipe(v.string(), v.regex(/^[0-9a-f]{64}$/)),
});

export const WorkspaceManifestSchema = v.strictObject({
	kind: v.literal('portable-workspace'),
	format: v.literal(WORKSPACE_FORMAT),
	id: WorkspaceIdSchema,
	/** What the person calls it. Left out by format 1, where its folder's name has to do. */
	name: v.optional(ProjectNameSchema),
});

export const ProjectManifestSchema = v.strictObject({
	kind: v.literal('portable-project'),
	format: v.literal(PROJECT_FORMAT),
	id: ProjectIdSchema,
	name: ProjectNameSchema,
	documents: v.pipe(v.array(DocumentEntrySchema), v.maxLength(MAX_PROJECT_ENTRIES)),
	assets: v.pipe(v.array(AssetEntrySchema), v.maxLength(MAX_PROJECT_ENTRIES)),
});

export type WorkspaceManifest = v.InferOutput<typeof WorkspaceManifestSchema>;
export type ProjectManifest = v.InferOutput<typeof ProjectManifestSchema>;
export type DocumentEntry = v.InferOutput<typeof DocumentEntrySchema>;
export type AssetEntry = v.InferOutput<typeof AssetEntrySchema>;

export type ManifestProblem =
	| 'too-large'
	| 'not-json'
	| 'wrong-kind'
	| 'newer-format'
	| 'no-migration'
	| 'invalid-shape'
	| 'repeated-identity'
	| 'colliding-paths';

export type ParsedManifest<T> =
	| { ok: true; manifest: T; migratedFrom: number | null }
	| { ok: false; problem: ManifestProblem };

/** Turns the manifest of one format into the next. Keyed by the format it reads. */
export type ManifestMigrations = Readonly<
	Record<number, (manifest: Record<string, unknown>) => Record<string, unknown>>
>;

interface ManifestReader<T> {
	kind: string;
	format: number;
	migrations: ManifestMigrations;
	accept(candidate: unknown): T | ManifestProblem;
}

export function readManifest<T extends object>(text: string, reader: ManifestReader<T>): ParsedManifest<T> {
	const refuse = (problem: ManifestProblem) => ({ ok: false as const, problem });
	if (text.length > MAX_MANIFEST_CHARACTERS) return refuse('too-large');
	let candidate: unknown;
	try {
		candidate = JSON.parse(text);
	} catch {
		return refuse('not-json');
	}
	if (candidate === null || typeof candidate !== 'object' || Array.isArray(candidate)) return refuse('wrong-kind');
	let manifest = candidate as Record<string, unknown>;
	if (manifest.kind !== reader.kind) return refuse('wrong-kind');
	const stored = manifest.format;
	if (typeof stored !== 'number' || !Number.isSafeInteger(stored) || stored < 1) return refuse('invalid-shape');
	if (stored > reader.format) return refuse('newer-format');
	for (let format = stored; format < reader.format; format++) {
		if (!Object.hasOwn(reader.migrations, format)) return refuse('no-migration');
		try {
			manifest = { ...reader.migrations[format](manifest), format: format + 1 };
		} catch {
			return refuse('invalid-shape');
		}
	}
	const accepted = reader.accept(manifest);
	if (typeof accepted === 'string') return refuse(accepted);
	return { ok: true, manifest: accepted, migratedFrom: stored === reader.format ? null : stored };
}

function hasCollidingPaths(paths: readonly string[]): boolean {
	const files = new Set<string>();
	const folders = new Set<string>();
	for (const path of paths) {
		const key = pathCollisionKey(path);
		if (files.has(key) || folders.has(key)) return true;
		files.add(key);
		for (let slash = key.indexOf('/'); slash >= 0; slash = key.indexOf('/', slash + 1)) {
			const folder = key.slice(0, slash);
			if (files.has(folder)) return true;
			folders.add(folder);
		}
	}
	return false;
}

function acceptProject(candidate: unknown): ProjectManifest | ManifestProblem {
	const parsed = v.safeParse(ProjectManifestSchema, candidate);
	if (!parsed.success) return 'invalid-shape';
	const entries = [...parsed.output.documents, ...parsed.output.assets];
	if (new Set<string>(entries.map(({ id }) => id)).size !== entries.length) return 'repeated-identity';
	return hasCollidingPaths(entries.map(({ path }) => path)) ? 'colliding-paths' : parsed.output;
}

export const parseWorkspaceManifest = (text: string): ParsedManifest<WorkspaceManifest> =>
	readManifest(text, {
		kind: 'portable-workspace',
		format: WORKSPACE_FORMAT,
		migrations: { 1: (manifest) => manifest },
		accept: (candidate) => {
			const parsed = v.safeParse(WorkspaceManifestSchema, candidate);
			return parsed.success ? parsed.output : 'invalid-shape';
		},
	});

export const parseProjectManifest = (text: string): ParsedManifest<ProjectManifest> =>
	readManifest(text, { kind: 'portable-project', format: PROJECT_FORMAT, migrations: {}, accept: acceptProject });

export const manifestText = <T extends { kind: string; format: number }>(manifest: T) =>
	`${JSON.stringify(manifest, null, '\t')}\n`;
