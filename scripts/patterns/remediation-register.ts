/**
 * The remediation register (POE Slice 6), DERIVED from the Slice 5 inventory's findings
 * (`slice-5-inventory.json`, the one copy of the finding text) and an authored classification of
 * the judgment calls (`remediation-classification.json`, no finding text). Nothing here is a
 * second list of findings: change a finding in the inventory and the register follows.
 *
 *   bun run scripts/patterns/remediation-register.ts          write remediation-register.md
 *   bun run scripts/patterns/remediation-register.ts --check  fail when it is not current
 *
 * Classes keep apart what a finding IS. "Missing verification" is the default, and it is never read
 * as a defect: a finding is an implementation defect only when a reviewer confirmed it.
 *
 * Priority: the record's risk domain from the inventory (security and privacy 1 … operational
 * reliability 6), then the class (a confirmed defect or an ineffective gate before a contradiction,
 * before an attribution error, before a gap). The number of proven records is not an objective and
 * appears nowhere in the ranking.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = join(import.meta.dirname, '..', '..');
const DIR = join(ROOT, 'docs', 'blueprint', 'architecture', 'pattern-ontology-engineering');
const OUT = join(DIR, 'remediation-register.md');

export const REMEDIATION_CLASSES = [
	'implementation-defect',
	'ineffective-test',
	'contradictory-invariant',
	'incorrect-attribution',
	'partial-verification',
	'missing-verification',
	'unavailable-execution-environment',
] as const;
type RemediationClass = (typeof REMEDIATION_CLASSES)[number];

const CLASS_LABEL: Record<RemediationClass, string> = {
	'implementation-defect': 'confirmed implementation defect',
	'ineffective-test': 'vacuous or ineffective test',
	'contradictory-invariant': 'contradictory invariant',
	'incorrect-attribution': 'incorrect evidence attribution',
	'partial-verification': 'partial verification',
	'missing-verification': 'missing verification',
	'unavailable-execution-environment': 'unavailable execution environment',
};

/** Wording rules for the findings nobody classified by hand, strongest first. */
const RULES: [RemediationClass, RegExp][] = [
	['contradictory-invariant', /\bContradiction\b|\bTension with\b|narrows the invariant|Off-by-one/],
	[
		'ineffective-test',
		/vacuous|no-op|returns early|iterates an empty|cannot distinguish|accepts either|silently skip|by reference \(===\)/,
	],
	[
		'incorrect-attribution',
		/which this record does not list|is not listed|not in the record's tests|not among this record's tests|does not match what it asserts|overstates|registry note|is titled|listed under [a-z-]+\)|cites .* not in/,
	],
	[
		'unavailable-execution-environment',
		/in a browser|real browser|cargo|in Node rather than|single-connection PGlite|against Neon|python3|outside bun run validate|mocks? redis|Redis is mocked|Redis mocked|Redis tier is never|against a Redis client|service-worker context/i,
	],
	['missing-verification', /^(?:None of|No listed test|Nothing (?:listed|asserts|verifies|detects))/],
	['partial-verification', /\bonly\b|approximated|indirectly|for two .* only|single example|one fixture|end states/],
];

/** Slice 6's targeted workstreams: named areas, by record. Planned, not started. */
const WORKSTREAMS: { id: string; title: string; records: string[]; classes?: RemediationClass[] }[] = [
	{ id: 'W1', title: 'Encryption key persistence', records: ['encryption-key-ring'] },
	{
		id: 'W2',
		title: 'Secret and sensitive-value logging',
		records: ['name-check', 'external-service-runtime', 'mcp-protocol-evolution'],
	},
	{
		id: 'W3',
		title: 'Per-user quotas and limiters',
		records: ['multi-source-aggregation', 'name-check', 'provider-routing'],
	},
	{
		id: 'W4',
		title: 'External MCP tool trust boundaries',
		records: ['mcp-client', 'mcp-app-provider', 'agent-to-agent', 'untrusted-content-boundary'],
	},
	{
		id: 'W5',
		title: 'Concurrent database leases and the outbox',
		records: ['durable-step-execution', 'notification-outbox', 'job-scheduling'],
	},
	{ id: 'W6', title: 'Multi-client core', records: ['multi-client-core', 'ai-tool-harness', 'ai-surfaces'] },
	{ id: 'W7', title: 'Retrieval endpoints', records: ['retrieval-endpoints', 'layered-rag', 'derivation-key'] },
	{ id: 'W8', title: 'Contradictory invariants', records: [], classes: ['contradictory-invariant'] },
];

interface Override {
	class: RemediationClass;
	status?: 'fixed' | 'open';
	releaseBlocker?: boolean;
	why?: string;
}
interface Inventory {
	records: Record<
		string,
		{ kind: string; authored: { findings: string[]; remediationPriority?: { rank: number; class: string } } }
	>;
}

const inventory = JSON.parse(readFileSync(join(DIR, 'slice-5-inventory.json'), 'utf8')) as Inventory;
const classification = JSON.parse(readFileSync(join(DIR, 'remediation-classification.json'), 'utf8')) as {
	overrides: Record<string, Override>;
};

interface Entry {
	key: string;
	record: string;
	text: string;
	class: RemediationClass;
	classifiedBy: 'review' | 'wording';
	domainRank: number;
	domain: string;
	status: 'fixed' | 'open';
	releaseBlocker: boolean;
	why?: string;
}

const entries: Entry[] = [];
const unknownOverrides = new Set(Object.keys(classification.overrides));
for (const [record, data] of Object.entries(inventory.records)) {
	data.authored.findings.forEach((text, index) => {
		const key = `${record}#${index}`;
		const override = classification.overrides[key];
		unknownOverrides.delete(key);
		const ruled = RULES.find(([, pattern]) => pattern.test(text))?.[0] ?? 'missing-verification';
		if (override && !REMEDIATION_CLASSES.includes(override.class))
			throw new Error(`${key}: unknown class ${override.class}`);
		entries.push({
			key,
			record,
			text,
			class: override?.class ?? ruled,
			classifiedBy: override ? 'review' : 'wording',
			domainRank: data.authored.remediationPriority?.rank ?? 7,
			domain: data.authored.remediationPriority?.class ?? 'unranked',
			status: override?.status ?? 'open',
			releaseBlocker: override?.releaseBlocker === true,
			why: override?.why,
		});
	});
}
if (unknownOverrides.size > 0) {
	console.error(
		`remediation-classification.json names findings the inventory does not have: ${[...unknownOverrides].join(', ')}`,
	);
	process.exit(1);
}

const classRank = (c: RemediationClass) => REMEDIATION_CLASSES.indexOf(c);
entries.sort(
	(a, b) =>
		Number(b.releaseBlocker) - Number(a.releaseBlocker) ||
		a.domainRank - b.domainRank ||
		classRank(a.class) - classRank(b.class) ||
		a.key.localeCompare(b.key, 'en'),
);
const priorityOf = (e: Entry) =>
	e.releaseBlocker
		? 'P0'
		: e.domainRank <= 2 && classRank(e.class) <= classRank('contradictory-invariant')
			? 'P1'
			: e.domainRank <= 3 || classRank(e.class) <= classRank('incorrect-attribution')
				? 'P2'
				: 'P3';

const cell = (text: string) => text.replace(/\|/g, '\\|').replace(/\n/g, ' ');
const count = <T extends string>(values: T[]) =>
	values.reduce<Record<string, number>>((acc, value) => {
		acc[value] = (acc[value] ?? 0) + 1;
		return acc;
	}, {});

const byClass = count(entries.map((e) => e.class));
const byPriority = count(entries.map(priorityOf));
const lines: string[] = [
	'# Remediation register (POE Slice 6)',
	'',
	'> GENERATED by `bun run scripts/patterns/remediation-register.ts` from `slice-5-inventory.json` (the findings) and',
	'> `remediation-classification.json` (the reviewed judgments). Never edit by hand; `--check` keeps it current.',
	'',
	`${entries.length} findings. A finding is classified by review where the classification file names it, otherwise by its`,
	'wording. **Missing verification is not a defect**: only a reviewed, confirmed finding is an implementation defect. The',
	'number of proven records is not an objective and does not enter the ranking.',
	'',
	'## By class',
	'',
	'| Class | Findings | By review |',
	'|---|---|---|',
	...REMEDIATION_CLASSES.map(
		(c) =>
			`| ${CLASS_LABEL[c]} | ${byClass[c] ?? 0} | ${entries.filter((e) => e.class === c && e.classifiedBy === 'review').length} |`,
	),
	'',
	'## By priority',
	'',
	'P0 release blocker (a confirmed critical security defect, or an ineffective mandatory security gate) · P1 security,',
	'privacy or data integrity with an ineffective test, a contradiction or a defect · P2 the same domains with a gap, or any',
	'domain with an attribution error or worse · P3 the rest.',
	'',
	'| Priority | Findings | Fixed in Slice 6 |',
	'|---|---|---|',
	...['P0', 'P1', 'P2', 'P3'].map(
		(p) =>
			`| ${p} | ${byPriority[p] ?? 0} | ${entries.filter((e) => priorityOf(e) === p && e.status === 'fixed').length} |`,
	),
	'',
	'## Release blockers',
	'',
	'| Finding | Status | What was done |',
	'|---|---|---|',
	...entries.filter((e) => e.releaseBlocker).map((e) => `| \`${e.key}\` | ${e.status} | ${cell(e.why ?? '')} |`),
	'',
	'A fixed blocker stays listed until the fix is on `main`: the branch is not production.',
	'',
	'## Fixed in Slice 6',
	'',
	'| Finding | Class | What was done |',
	'|---|---|---|',
	...entries
		.filter((e) => e.status === 'fixed')
		.map((e) => `| \`${e.key}\` | ${CLASS_LABEL[e.class]} | ${cell(e.why ?? '')} |`),
	'',
	'## Targeted workstreams (prepared, not started)',
	'',
	...WORKSTREAMS.flatMap((w) => {
		const members = entries.filter(
			(e) => e.status === 'open' && (w.records.includes(e.record) || (w.classes ?? []).includes(e.class)),
		);
		return [
			`### ${w.id} ${w.title}`,
			'',
			`${members.length} open finding(s): ${Object.entries(count(members.map((e) => CLASS_LABEL[e.class])))
				.map(([c, n]) => `${n} ${c}`)
				.join(', ')}.`,
			'',
			...members.map((e) => `- \`${e.key}\` (${priorityOf(e)}, ${CLASS_LABEL[e.class]}) ${cell(e.text)}`),
			'',
		];
	}),
	'## All findings',
	'',
	'| Priority | Finding | Domain | Class | By | Status | Finding text (from the inventory) |',
	'|---|---|---|---|---|---|---|',
	...entries.map(
		(e) =>
			`| ${priorityOf(e)} | \`${e.key}\` | ${e.domain} | ${CLASS_LABEL[e.class]} | ${e.classifiedBy} | ${e.status} | ${cell(e.text)} |`,
	),
	'',
];
const markdown = lines.join('\n');

if (process.argv.includes('--check')) {
	let committed = '';
	try {
		committed = readFileSync(OUT, 'utf8');
	} catch {}
	if (committed !== markdown) {
		console.error('remediation-register.md is not current: run `bun run scripts/patterns/remediation-register.ts`');
		process.exit(1);
	}
	console.log(`remediation-register.md current (${entries.length} findings)`);
} else {
	writeFileSync(OUT, markdown);
	console.log(
		`remediation-register.md: ${entries.length} findings; ${Object.entries(byClass)
			.map(([c, n]) => `${c} ${n}`)
			.join(' · ')}; ${Object.entries(byPriority)
			.map(([p, n]) => `${p} ${n}`)
			.join(' · ')}`,
	);
}
