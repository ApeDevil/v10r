import * as v from 'valibot';
import { FINDING_KINDS, type GoingPublicFinding } from './going-public-finding.ts';
import { matchesPathGlob } from './path-glob.ts';

export const EXCEPTIONS_FILE = 'going-public-exceptions.json';

const ReasonSchema = v.pipe(v.string(), v.trim(), v.minLength(10, 'a reason of at least 10 characters is required'));

const GoingPublicExceptionsSchema = v.strictObject({
	accepted: v.optional(
		v.array(
			v.strictObject({
				kind: v.picklist(FINDING_KINDS),
				path: v.pipe(v.string(), v.minLength(1)),
				findings: v.pipe(v.number(), v.integer(), v.minValue(1)),
				reason: ReasonSchema,
			}),
		),
		[],
	),
	publicRepositories: v.optional(
		v.array(
			v.strictObject({
				repository: v.pipe(
					v.string(),
					v.regex(/^[\w.-]+(?:\/[\w.-]+){2,}$/, 'write it as host/owner/name'),
					v.toLowerCase(),
				),
				reason: ReasonSchema,
			}),
		),
		[],
	),
});

export type GoingPublicExceptions = v.InferOutput<typeof GoingPublicExceptionsSchema>;
export const NO_EXCEPTIONS: GoingPublicExceptions = { accepted: [], publicRepositories: [] };

export const parseExceptions = (text: string): GoingPublicExceptions =>
	v.parse(GoingPublicExceptionsSchema, JSON.parse(text));

export interface ExceptionOutcome {
	open: GoingPublicFinding[];
	acceptedCount: number;
	outdated: string[];
}

export function applyExceptions(findings: GoingPublicFinding[], { accepted }: GoingPublicExceptions): ExceptionOutcome {
	const settled = new Set<GoingPublicFinding>();
	const outdated: string[] = [];
	for (const { kind, path, findings: expected } of accepted) {
		const covered = findings.filter((finding) => finding.kind === kind && matchesPathGlob(path, finding.path));
		if (covered.length === expected) for (const finding of covered) settled.add(finding);
		else outdated.push(`${kind} in ${path}: accepts ${expected}, found ${covered.length}`);
	}
	return { open: findings.filter((finding) => !settled.has(finding)), acceptedCount: settled.size, outdated };
}
