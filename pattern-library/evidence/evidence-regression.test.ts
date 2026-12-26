import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { graphOf } from '../pattern-graph.ts';
import { parseRegistry, type Registry } from '../schema.ts';
import { type LedgerObservation, laneOf, type VerificationLedger } from './evidence-model.ts';
import {
	type EvidenceNoteKind,
	type EvidenceRevision,
	evidenceRegressions,
	incomparable,
	type LossKind,
	regressionReport,
} from './evidence-regression.ts';
import { invariantDigestOf } from './invariant-digest.ts';
import { buildProjection } from './projection.ts';
import type { GapRisk } from './verification-gaps.ts';

const ROOT = resolve(import.meta.dirname, '..');
const read = <T>(path: string) => JSON.parse(readFileSync(join(ROOT, path), 'utf8')) as T;

/** What a revision is made of before anything is derived. `stale` names results about older files. */
interface Library {
	registry: Registry;
	ledger: VerificationLedger;
	risks: Record<string, GapRisk>;
	reconciled: { previousId: string; target: string; reason: string }[];
	corrections: { record: string; before: string; reason: string }[];
	stale: Set<string>;
}

function revision(name: string, { registry, ledger, stale, ...authored }: Library): EvidenceRevision {
	const recorded = new Map(ledger.observations.map((entry) => [entry.evidence, entry.contentIdentity]));
	const graph = graphOf(registry);
	const projection = buildProjection(
		registry,
		ledger,
		({ ref }) => ({ identity: stale.has(ref) ? 'changed' : (recorded.get(ref) ?? 'none'), missing: [] }),
		(id) => graph.generalizations(id),
	);
	return { name, registry, projection, observations: ledger.observations, ...authored };
}

function observed(registry: Registry, id: string, run = 'passed'): LedgerObservation {
	const [recordId, slug] = id.split('/');
	const record = registry.patterns.find((entry) => entry.id === recordId);
	const evidence = record?.evidence.find((entry) => entry.id === slug);
	if (!record || !evidence) throw new Error(id);
	return {
		evidence: id,
		record: recordId,
		kind: evidence.kind,
		lane: laneOf(evidence),
		result: run as LedgerObservation['result'],
		counts: {
			...{ passed: run === 'passed' ? 5 : 0, failed: run === 'failed' ? 1 : 0, expectedFailures: 0 },
			...{ unexpectedPasses: 0, skipped: 0, missing: 0 },
		},
		missing: [],
		failures: [],
		covers: evidence.covers,
		declaredEnvironments: evidence.environments,
		observed: { runner: 'vitest 4', runtime: 'node 22', platform: 'linux-x64', environments: ['node'] },
		executedAt: '2026-12-01T00:00:00.000Z',
		contentIdentity: '0'.repeat(32),
		packages: {},
		invariantDigests: Object.fromEntries(
			evidence.covers.map(({ invariant }) => [
				`${recordId}#${invariant}`,
				invariantDigestOf(record.invariants.find(({ key }) => key === invariant)?.text ?? ''),
			]),
		),
		provenance: { by: 'cloud', command: 'bun run test' },
		run: '00000000-0000-0000-0000-000000000000',
	};
}

function vault(): Library {
	const check = (id: string, covers: object[], claims?: object[]) => ({
		...{ id, kind: 'unit-test', path: `src/${id}.test.ts`, covers, environments: ['node'] },
		...(claims ? { claims } : {}),
	});
	const registry = {
		assumptions: [],
		patterns: [
			{
				id: 'vault',
				kind: 'pattern',
				code: [{ path: 'src/vault.ts' }],
				...{ builds_on: [], composes: [], specializes: null, references: [], needs: [] },
				invariants: [
					{ key: 'never-logged', text: 'A secret is never logged.' },
					{ key: 'owner-only', text: 'Only the owner opens it.' },
					{ key: 'tidy', text: 'Rows are sorted.' },
					{ key: 'fresh-claim', text: 'Nobody has graded this.' },
				],
				evidence: [
					check('logs', [{ invariant: 'never-logged' }]),
					check('owner', [{ invariant: 'owner-only', partial: 'one role' }]),
					check('owner-door', [{ invariant: 'owner-only', partial: 'one door' }]),
					check('sorting', [{ invariant: 'tidy' }]),
					check('ungraded', [{ invariant: 'fresh-claim' }]),
					check(
						'refusals',
						[],
						[
							{ scope: 'security', claim: 'A stranger is refused.' },
							{ scope: 'security', claim: 'A refusal says nothing.' },
							{ scope: 'capability', claim: 'A row is drawn.' },
						],
					),
				],
			},
		],
	} as unknown as Registry;
	const ids = registry.patterns.flatMap((record) => record.evidence.map(({ id }) => `${record.id}/${id}`));
	return {
		registry,
		ledger: { format: 2, note: '', observations: ids.map((id) => observed(registry, id)) },
		risks: { 'vault#never-logged': 'high', 'vault#owner-only': 'high', 'vault#tidy': 'low' },
		reconciled: [],
		corrections: [],
		stale: new Set(),
	};
}

const evidenceOf = ({ registry }: Library, id: string) => {
	const entry = registry.patterns[0].evidence.find((candidate) => candidate.id === id);
	if (!entry) throw new Error(id);
	return entry;
};
const without = <T extends object>(entries: T[], id: string) =>
	entries.splice(0, entries.length, ...entries.filter((entry) => !Object.values(entry).includes(id)));
const drop = (library: Library, id: string) => {
	without(library.registry.patterns[0].evidence, id);
	without(library.ledger.observations, `vault/${id}`);
};
const rerun = (library: Library, id: string, result?: string) => {
	without(library.ledger.observations, `vault/${id}`);
	library.ledger.observations.push(observed(library.registry, `vault/${id}`, result));
};
const reword = (library: Library, key: string, text: string) => {
	for (const invariant of library.registry.patterns[0].invariants) if (invariant.key === key) invariant.text = text;
};
const observationOf = ({ ledger }: Library, id: string) =>
	ledger.observations.find(({ evidence }) => evidence === `vault/${id}`) as LedgerObservation;

function compared(change: (library: Library) => void) {
	const head = vault();
	change(head);
	return evidenceRegressions(revision('base', vault()), revision('head', head));
}

describe('a critical loss', () => {
	const cases: [string, (library: Library) => void, LossKind, string][] = [
		[
			'a guarantee deleted together with its check',
			(library) => {
				without(library.registry.patterns[0].invariants, 'never-logged');
				drop(library, 'logs');
			},
			'claim-removed',
			'vault#never-logged',
		],
		[
			'a security claim deleted from a check that stays',
			(library) => evidenceOf(library, 'refusals').claims?.shift(),
			'claim-removed',
			'vault/refusals',
		],
		['a check deleted', (library) => drop(library, 'logs'), 'evidence-lost', 'vault#never-logged'],
		[
			'one of two checks deleted while the guarantee stays partial',
			(library) => drop(library, 'owner-door'),
			'evidence-lost',
			'vault#owner-only',
		],
		[
			'a check that no longer covers the guarantee',
			(library) => {
				evidenceOf(library, 'logs').covers = [];
				rerun(library, 'logs');
			},
			'evidence-lost',
			'vault#never-logged',
		],
		[
			'a check narrowed from the whole to a part',
			(library) => {
				evidenceOf(library, 'logs').covers = [{ invariant: 'never-logged', partial: 'one logger' }];
				rerun(library, 'logs');
			},
			'evidence-lost',
			'vault#never-logged',
		],
		['a check that fails now', (library) => rerun(library, 'logs', 'failed'), 'evidence-lost', 'vault#never-logged'],
		[
			'a check with no result',
			(library) => without(library.ledger.observations, 'vault/logs'),
			'evidence-lost',
			'vault#never-logged',
		],
		[
			'a result about older files',
			(library) => library.stale.add('vault/logs'),
			'evidence-stale',
			'vault#never-logged',
		],
		[
			'a guarantee reworded without a new run',
			(library) => reword(library, 'never-logged', 'A secret is rarely logged.'),
			'evidence-stale',
			'vault#never-logged',
		],
		[
			'one of two security claims deleted while the other is reworded',
			(library) => {
				evidenceOf(library, 'refusals').claims = [{ scope: 'security', claim: 'Refusals are quick.' }];
			},
			'claim-removed',
			'vault/refusals',
		],
		[
			'a new check that fails beside a lane this machine does not have',
			(library) => {
				rerun(library, 'logs', 'unavailable');
				library.registry.patterns[0].evidence.push({
					...{ id: 'console', kind: 'unit-test', path: 'src/console.test.ts', environments: ['node'] },
					covers: [{ invariant: 'never-logged' }],
				});
				rerun(library, 'console', 'failed');
			},
			'evidence-lost',
			'vault#never-logged',
		],
		[
			'a security claim whose check is stale',
			(library) => library.stale.add('vault/refusals'),
			'evidence-stale',
			'vault/refusals',
		],
		[
			'the loss of a guarantee nobody graded',
			(library) => drop(library, 'ungraded'),
			'evidence-lost',
			'vault#fresh-claim',
		],
		[
			'a loss excused by a lower grade in the same change',
			(library) => {
				drop(library, 'logs');
				library.risks['vault#never-logged'] = 'low';
			},
			'evidence-lost',
			'vault#never-logged',
		],
	];

	it.each(cases)('is %s', (_name, change, kind, subject) => {
		const critical = compared(change).losses.filter((loss) => loss.critical);
		expect([...new Set(critical.map((loss) => `${loss.kind} ${loss.subject}`))]).toEqual([`${kind} ${subject}`]);
	});

	it('is not a loss of something graded low', () => {
		const { losses } = compared((library) => drop(library, 'sorting'));
		expect(losses.map(({ subject, critical }) => [subject, critical])).toEqual([['vault#tidy', false]]);
	});
});

describe('no loss', () => {
	const cases: [string, (library: Library) => void, EvidenceNoteKind | undefined][] = [
		['the same revision', () => {}, undefined],
		[
			'a check renamed without another change',
			(library) => {
				evidenceOf(library, 'logs').id = 'log-lines';
				without(library.ledger.observations, 'vault/logs');
				rerun(library, 'log-lines');
			},
			undefined,
		],
		[
			'another check in the place of the old one',
			(library) => {
				Object.assign(evidenceOf(library, 'owner-door'), { id: 'every-door', path: 'src/every-door.test.ts' });
				without(library.ledger.observations, 'vault/owner-door');
				rerun(library, 'every-door');
			},
			'replaced-check',
		],
		[
			'a removal that the corrections explain',
			(library) => {
				without(library.registry.patterns[0].invariants, 'never-logged');
				drop(library, 'logs');
				library.corrections.push({ record: 'vault', before: 'A secret is never logged.', reason: 'Split.' });
			},
			'explained-removal',
		],
		[
			'a new wording that was run again',
			(library) => {
				reword(library, 'never-logged', 'No secret reaches a log.');
				rerun(library, 'logs');
			},
			'wording',
		],
		[
			'a lower grade with the evidence in place',
			(library) => {
				library.risks['vault#owner-only'] = 'medium';
			},
			'lowered-risk',
		],
		[
			'a new guarantee without evidence',
			(library) => library.registry.patterns[0].invariants.push({ key: 'sealed', text: 'It is sealed at rest.' }),
			'new-without-evidence',
		],
		[
			'fewer tests behind a check that passes',
			(library) => {
				observationOf(library, 'logs').counts.passed = 3;
			},
			'fewer-tests',
		],
		[
			'another machine, runner and time',
			(library) => {
				for (const entry of library.ledger.observations) {
					Object.assign(entry.observed, { runner: 'vitest 5', runtime: 'node 24', platform: 'darwin-arm64' });
					entry.executedAt = '2026-12-26T00:00:00.000Z';
				}
			},
			'environment',
		],
		['a lane that this machine does not have', (library) => rerun(library, 'logs', 'unavailable'), 'environment'],
	];

	it.each(cases)('is %s', (_name, change, note) => {
		const { losses, notes } = compared(change);
		expect(losses).toEqual([]);
		expect([...new Set(notes.map(({ kind }) => kind))]).toEqual(note ? [note] : []);
	});

	it('is reported by noise, which still does not hide a real one', () => {
		const { losses } = compared((library) => {
			for (const entry of library.ledger.observations) entry.observed.platform = 'darwin-arm64';
			drop(library, 'logs');
		});
		expect(losses.map(({ subject }) => subject)).toEqual(['vault#never-logged']);
	});
});

describe('a revision whose projection does not belong to its registry', () => {
	it('is refused instead of compared', () => {
		const head = revision('head', vault());
		expect(incomparable(head)).toEqual([]);
		const other = vault();
		reword(other, 'tidy', 'Rows are shuffled.');
		expect(incomparable({ ...head, registry: other.registry })).toHaveLength(1);
		expect(incomparable({ ...head, projection: { ...head.projection, records: {} } })).toHaveLength(1);
	});
});

describe('the committed library', () => {
	const { registry } = parseRegistry(read('registry.json'));
	const assessed = {
		...read<Record<string, { risk: GapRisk }>>('evidence/partial-assessment.json'),
		...read<Record<string, { risk: GapRisk }>>('evidence/gap-assessment.json'),
	};
	const committed = (): Library => ({
		registry: structuredClone(registry as Registry),
		ledger: read<VerificationLedger>('evidence/verification-ledger.json'),
		risks: Object.fromEntries(Object.entries(assessed).map(([id, { risk }]) => [id, risk])),
		reconciled: [],
		corrections: [],
		stale: new Set(),
	});
	const base = revision('base', committed());
	const isCritical = (id: string) => (base.risks[id] ?? 'high') === 'high';
	const supported = Object.values(base.projection.records).flatMap(({ invariants }) =>
		invariants
			.filter(({ inherited, invariant, by }) => !inherited && by.length > 0 && isCritical(invariant))
			.map(({ invariant }) => invariant),
	);
	const missed = (head: Library, kind: LossKind) => {
		const found = new Set(
			evidenceRegressions(base, revision('head', head))
				.losses.filter((loss) => loss.critical && loss.kind === kind)
				.map(({ subject }) => subject),
		);
		return supported.filter((id) => !found.has(id));
	};

	it('lost nothing against itself', () => {
		const { losses, notes } = evidenceRegressions(base, revision('head', committed()));
		expect([losses, notes]).toEqual([[], []]);
	});

	it('reports every critical guarantee that is removed, uncovered or stale', () => {
		expect(supported.length).toBeGreaterThan(100);

		const removed = committed();
		for (const record of removed.registry.patterns)
			record.invariants = record.invariants.filter(({ key }) => !supported.includes(`${record.id}#${key}`));
		expect(missed(removed, 'claim-removed')).toEqual([]);

		const uncovered = committed();
		for (const record of uncovered.registry.patterns)
			for (const entry of record.evidence)
				entry.covers = entry.covers.filter(({ invariant }) => !supported.includes(`${record.id}#${invariant}`));
		expect(missed(uncovered, 'evidence-lost')).toEqual([]);

		const stale = committed();
		for (const { evidence } of stale.ledger.observations) stale.stale.add(evidence);
		expect(missed(stale, 'evidence-stale')).toEqual([]);
	});
});

describe('the report', () => {
	it('puts critical losses first and says that notes are no failure', () => {
		const report = regressionReport(
			compared((library) => {
				drop(library, 'logs');
				drop(library, 'sorting');
				library.risks['vault#owner-only'] = 'medium';
			}),
		);
		expect(report).toContain('**1 critical losses**, 1 others, 1 notes.');
		expect(report.indexOf('## Critical')).toBeLessThan(report.indexOf('## Not critical'));
		expect(report).toContain('| evidence-lost | `vault#never-logged` | high | verified | unverified |');
		expect(report).toContain('## To read, never a failure');
	});
});
