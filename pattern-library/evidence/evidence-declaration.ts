/**
 * Structural and semantic checks of the evidence a registry record declares (POE Slice 5).
 *
 * Run by `parseRegistry` for every record, so a registry with an unanchored, ambiguous or
 * self-promoting declaration never loads. File existence and route checks need the filesystem and
 * live in `pattern-library/validate.ts`.
 */
import {
	EVIDENCE_RUNNERS,
	EVIDENCE_SCOPES,
	type KeyedInvariant,
	MACHINE_EVIDENCE_KINDS,
	PATTERN_EVIDENCE_KINDS,
	type RegEvidence,
	TEST_IDENTITY_SEPARATOR,
} from './evidence-model.ts';

const KEY = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** The parts of a record the checks read; `chain` is the generalization chain, nearest first. */
export interface EvidenceSubject {
	id: string;
	tier: 'deep' | 'light';
	invariants: KeyedInvariant[];
	evidence: RegEvidence[];
	chain: { id: string; invariants: KeyedInvariant[]; evidence: RegEvidence[] }[];
}

function pathFits(entry: RegEvidence): string | null {
	switch (entry.kind) {
		case 'db-test':
			return entry.path.endsWith('.pglite.test.ts') ? null : 'a db-test is a *.pglite.test.ts file';
		case 'unit-test':
			return entry.path.endsWith('.test.ts') && !entry.path.endsWith('.pglite.test.ts')
				? null
				: 'a unit-test is a *.test.ts file outside the PGlite lane';
		case 'browser-test':
			return /^tests\/browser\/.+\.spec\.ts$/.test(entry.path)
				? null
				: 'a browser-test is a tests/browser/*.spec.ts file';
		case 'showcase':
			return entry.path.startsWith('/') ? null : 'a showcase is an app route';
		default:
			return null;
	}
}

export function checkEvidenceDeclarations(subject: EvidenceSubject, where: string): string[] {
	const errors: string[] = [];
	const keys = new Set<string>();
	for (const [index, invariant] of subject.invariants.entries()) {
		const at = `${where}.invariants[${index}]`;
		if (!KEY.test(invariant.key ?? '')) errors.push(`${at}.key: must be kebab-case`);
		if (keys.has(invariant.key)) errors.push(`${at}.key: duplicate key "${invariant.key}"`);
		keys.add(invariant.key);
		if (typeof invariant.text !== 'string' || invariant.text.trim().length === 0) errors.push(`${at}.text: empty`);
	}
	if (subject.tier === 'deep' && subject.invariants.length === 0)
		errors.push(`${where}.invariants: deep records must have at least one`);
	if (subject.tier === 'light' && subject.invariants.length > 0) {
		errors.push(`${where}.invariants: light records keep this empty — promote to tier "deep" instead`);
	}

	const inherited = new Map<string, { origin: string; evidencePaths: Set<string> }>();
	for (const parent of subject.chain) {
		for (const invariant of parent.invariants) {
			inherited.set(`${parent.id}#${invariant.key}`, {
				origin: parent.id,
				evidencePaths: new Set(parent.evidence.map((entry) => entry.path)),
			});
		}
	}

	const ids = new Set<string>();
	for (const [index, entry] of subject.evidence.entries()) {
		const at = `${where}.evidence[${index}] (${entry.id})`;
		if (!KEY.test(entry.id ?? '')) errors.push(`${at}.id: must be kebab-case`);
		if (ids.has(entry.id)) errors.push(`${at}.id: duplicate evidence id`);
		ids.add(entry.id);
		if (!PATTERN_EVIDENCE_KINDS.includes(entry.kind)) {
			errors.push(`${at}.kind: one of ${PATTERN_EVIDENCE_KINDS.join('|')}`);
			continue;
		}
		if (typeof entry.path !== 'string' || entry.path.length === 0) errors.push(`${at}.path: empty`);
		else {
			const misfit = pathFits(entry);
			if (misfit) errors.push(`${at}.path: ${misfit}`);
		}
		if (entry.tests !== undefined) {
			if (!Array.isArray(entry.tests) || entry.tests.length === 0)
				errors.push(`${at}.tests: omit it for the whole file, or name ≥ 1 identity`);
			else if (new Set(entry.tests).size !== entry.tests.length) errors.push(`${at}.tests: duplicate identity`);
			else if (
				entry.tests.some(
					(t) =>
						typeof t !== 'string' ||
						t.trim() === '' ||
						t.split(TEST_IDENTITY_SEPARATOR).some((part) => part.trim() === ''),
				)
			) {
				errors.push(`${at}.tests: each identity is "describe${TEST_IDENTITY_SEPARATOR}test" with no empty part`);
			}
		}
		if (!Array.isArray(entry.environments) || entry.environments.length === 0) {
			errors.push(`${at}.environments: name where it is meant to run`);
		}
		if (!Array.isArray(entry.covers)) {
			errors.push(`${at}.covers: must be an array`);
			continue;
		}
		const covered = new Set<string>();
		for (const coverage of entry.covers) {
			const target = coverage.invariant;
			if (covered.has(target)) errors.push(`${at}: covers ${target} twice`);
			covered.add(target);
			if (
				coverage.partial !== undefined &&
				(typeof coverage.partial !== 'string' || coverage.partial.trim().length < 8)
			) {
				errors.push(`${at}: the partial coverage of ${target} must say what is left out`);
			}
			if (target.includes('#')) {
				const origin = inherited.get(target);
				if (!origin) {
					errors.push(`${at}: covers ${target}, which is not an invariant of its generalization chain`);
				} else if (origin.evidencePaths.has(entry.path) && !entry.sharedScope) {
					errors.push(
						`${at}: ${entry.path} is also ${origin.origin}'s evidence; covering its inherited invariant here needs "sharedScope" (why it verifies THIS implementation)`,
					);
				}
			} else if (!keys.has(target)) {
				errors.push(`${at}: covers "${target}", which is not one of this record's invariant keys`);
			}
		}
		for (const claim of entry.claims ?? []) {
			if (!EVIDENCE_SCOPES.includes(claim.scope) || typeof claim.claim !== 'string' || claim.claim.trim().length < 12) {
				errors.push(`${at}.claims: each claim is {scope: ${EVIDENCE_SCOPES.join('|')}, claim: a sentence}`);
			}
		}
		const scoped = entry.covers.length > 0 || (entry.claims ?? []).length > 0;
		if (!scoped && entry.kind !== 'showcase' && !(entry.note ?? '').startsWith('unscoped:')) {
			errors.push(`${at}: declares no scope; keep it only as "note": "unscoped: <why>"`);
		}
		if (entry.kind === 'showcase') {
			const check = subject.evidence.find((other) => other.id === entry.verifiedBy);
			if (entry.verifiedBy !== undefined && (!check || check.kind !== 'browser-test')) {
				errors.push(`${at}.verifiedBy: must name a browser-test of this record`);
			} else if (check && !(check.routes ?? []).includes(entry.path)) {
				errors.push(`${at}.verifiedBy: ${check.id} does not declare the route ${entry.path} among its routes`);
			}
			if (entry.covers.length > 0) errors.push(`${at}.covers: a showcase demonstrates; it verifies no invariant`);
		} else if (entry.verifiedBy !== undefined) {
			errors.push(`${at}.verifiedBy: only a showcase is verified by another check`);
		}
		if (entry.routes !== undefined && entry.kind !== 'browser-test')
			errors.push(`${at}.routes: only a browser-test visits routes`);
		if (entry.runner !== undefined && (entry.kind !== 'unit-test' || !EVIDENCE_RUNNERS.includes(entry.runner))) {
			errors.push(`${at}.runner: only a unit-test names a runner (${EVIDENCE_RUNNERS.join('|')})`);
		}
		if (entry.appRoute !== undefined && (entry.kind !== 'showcase' || entry.appRoute !== true)) {
			errors.push(`${at}.appRoute: only a showcase is marked, and only as true`);
		}
	}
	for (const [index, invariant] of subject.invariants.entries()) {
		if (!invariant.combined) continue;
		const at = `${where}.invariants[${index}].combined`;
		if (!Array.isArray(invariant.combined.evidence) || invariant.combined.evidence.length < 2) {
			errors.push(`${at}: a reviewed group names ≥ 2 checks`);
			continue;
		}
		if ((invariant.combined.why ?? '').trim().length < 30)
			errors.push(`${at}.why: say how the parts add up to the whole`);
		if (new Set(invariant.combined.evidence).size !== invariant.combined.evidence.length) {
			errors.push(`${at}: a member is named twice; a group is distinct checks`);
		}
		for (const slug of invariant.combined.evidence) {
			const member = subject.evidence.find((entry) => entry.id === slug);
			if (!member) errors.push(`${at}: no evidence "${slug}" in this record`);
			else if (!MACHINE_EVIDENCE_KINDS.includes(member.kind)) {
				errors.push(
					`${at}: "${slug}" is a ${member.kind}; only machine checks (${MACHINE_EVIDENCE_KINDS.join(', ')}) can be members — a measurement, showcase or live check never establishes verification`,
				);
			} else if (!member.covers.some((coverage) => coverage.invariant === invariant.key)) {
				errors.push(`${at}: "${slug}" does not cover ${invariant.key}`);
			}
		}
	}
	return errors;
}
