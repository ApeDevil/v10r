import type { Registry } from '../schema.ts';
import type { EvidenceDecisionState, HealthState } from './derive-maturity.ts';
import { HEALTH_STATES } from './derive-maturity.ts';
import { laneOf, type VerificationLane } from './evidence-model.ts';
import type { VerificationProjection } from './projection.ts';

/**
 * What it takes for a declared check to count again.
 *
 * `rerun`: a runner here can execute it and record the result.
 * `repair`: it ran and did not pass, or its declaration names something that is gone.
 * `deployment`: it observes a deployment, so its result never becomes current for these files.
 * `no-recorder`: the check is a script or a measurement, and nothing writes its result into the ledger.
 * `no-check`: a showcase that names no check of its route.
 * `through-check`: a showcase that counts again when the check it names does.
 * `no-scope`: it states neither a guarantee nor a claim, so a pass shows nothing about the record.
 */
export const EVIDENCE_REMEDIES = [
	'rerun',
	'repair',
	'deployment',
	'no-recorder',
	'through-check',
	'no-check',
	'no-scope',
] as const;
export type EvidenceRemedy = (typeof EVIDENCE_REMEDIES)[number];

const REMEDY_TEXT: Record<EvidenceRemedy, string> = {
	rerun: 'Run its lane, then `bun run patterns:evidence`.',
	repair: 'Read the failure, repair the code, the check or the declaration, then run its lane.',
	deployment: 'None: a deployment result is history, never proof of these files.',
	'no-recorder': 'Run by hand; the ledger has no recorder for it.',
	'through-check': 'Make the check it names current.',
	'no-check': 'Declare a check of the route and name it in `verifiedBy`.',
	'no-scope': 'State what it shows, or remove it from the record.',
};

export const LANE_COMMANDS: Partial<Record<VerificationLane, string>> = {
	vitest: 'bun run test',
	bun: 'bun run test:mcp',
	playwright: 'bun run test:browser',
};

/** What changed between the commit that first carried an observation and today's files. */
export interface ObservationOrigin {
	commit: string;
	date: string;
	changedFiles: string[];
	declarationChanged: boolean;
}

export interface UncountedEvidence {
	evidence: string;
	lane: VerificationLane;
	states: HealthState[];
	remedy: EvidenceRemedy;
	path: string;
	origin?: ObservationOrigin;
}

const isHealthState = (state: EvidenceDecisionState): state is HealthState =>
	(HEALTH_STATES as readonly string[]).includes(state);

export function uncountedEvidence(
	registry: Registry,
	projection: VerificationProjection,
	originOf: (evidence: string) => ObservationOrigin | undefined = () => undefined,
): UncountedEvidence[] {
	return registry.patterns.flatMap((record) => {
		const verification = projection.records[record.id];
		return record.evidence.flatMap((entry): UncountedEvidence[] => {
			const evidence = `${record.id}/${entry.id}`;
			const decision =
				verification?.evidence.find((candidate) => candidate.evidence === evidence)?.decision ?? 'not-run';
			const states = [
				...new Set([
					...(verification?.health ?? []).filter((finding) => finding.evidence === evidence).map(({ state }) => state),
					...(isHealthState(decision) ? [decision] : []),
				]),
			];
			if (states.length === 0) return [];
			const lane = laneOf(entry);
			const origin = states.includes('stale') ? originOf(evidence) : undefined;
			const remedy = ((): EvidenceRemedy => {
				if (entry.kind === 'showcase') return entry.verifiedBy ? 'through-check' : 'no-check';
				if (entry.kind === 'live-check') return 'deployment';
				if (!LANE_COMMANDS[lane]) return 'no-recorder';
				if (states.some((state) => state !== 'stale' && state !== 'not-run' && state !== 'unscoped')) return 'repair';
				return states.includes('stale') || states.includes('not-run') ? 'rerun' : 'no-scope';
			})();
			return [{ evidence, lane, states, remedy, path: entry.path, ...(origin ? { origin } : {}) }];
		});
	});
}

const SHOWN_FILES = 6;

function originText({ commit, date, changedFiles, declarationChanged }: ObservationOrigin): string {
	const shown = changedFiles.slice(0, SHOWN_FILES).map((file) => `\`${file}\``);
	const more = changedFiles.length > SHOWN_FILES ? [`${changedFiles.length - SHOWN_FILES} more`] : [];
	const changes = [...(declarationChanged ? ['its declaration'] : []), ...shown, ...more];
	return `${commit.slice(0, 8)} (${date}); since then: ${changes.join(', ') || 'no covered file (a package, the wording of a guarantee or the identity rule)'}`;
}

export function freshnessReport(uncounted: readonly UncountedEvidence[], declared: number): string {
	const of = (remedy: EvidenceRemedy) => uncounted.filter((entry) => entry.remedy === remedy);
	const used = EVIDENCE_REMEDIES.filter((remedy) => of(remedy).length > 0);
	return [
		'# Evidence that does not count today',
		'',
		`${uncounted.length} of ${declared} declared pieces of evidence have no result that counts for these files.`,
		'',
		'| Remedy | Count | What makes it count |',
		'|---|---|---|',
		...used.map((remedy) => `| ${remedy} | ${of(remedy).length} | ${REMEDY_TEXT[remedy]} |`),
		'',
		'| Evidence | State | Lane | Remedy | File | Recorded at |',
		'|---|---|---|---|---|---|',
		...used
			.filter((remedy) => remedy !== 'no-check')
			.flatMap(of)
			.map(
				({ evidence, states, lane, remedy, path, origin }) =>
					`| \`${evidence}\` | ${states.join(', ')} | ${lane} | ${remedy} | \`${path}\` | ${origin ? originText(origin) : ''} |`,
			),
		'',
		...(of('no-check').length > 0
			? [
					`Showcases that name no check: ${of('no-check')
						.map(({ evidence }) => `\`${evidence}\``)
						.join(', ')}.`,
					'',
				]
			: []),
	].join('\n');
}
