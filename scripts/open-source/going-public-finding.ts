export const FINDING_KINDS = [
	'secret',
	'private-key',
	'environment-file',
	'home-path',
	'email-address',
	'device-address',
	'private-repository',
	'missing-licence',
	'large-file',
	'unread',
] as const;

export type FindingKind = (typeof FINDING_KINDS)[number];

export interface GoingPublicFinding {
	kind: FindingKind;
	path: string;
	line: number | null;
	rule: string;
}

export function describeFinding({ kind, path, line, rule }: GoingPublicFinding): string {
	return `${line === null ? path : `${path}:${line}`}  ${kind}  ${rule}`;
}
