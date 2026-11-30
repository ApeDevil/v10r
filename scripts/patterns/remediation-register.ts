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
 * Priority (Slice 7): by CONSEQUENCE first — what would go wrong if the claim were false: key
 * persistence, secret logging, authentication and authorization, per-user quotas, tenant isolation,
 * external tool approval, security decisions on stale state, concurrent durable execution — then the
 * class (a confirmed defect, an ineffective gate or a contradiction before a gap). A finding's
 * consequence comes from its record (the workstreams) or its wording, first match in that order;
 * the rules are below. Slice 6's domain-first priority is kept beside it as history. The number of
 * proven records is not an objective and appears nowhere in the ranking.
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

/** Consequences, most harmful first: a record listed, or wording matched, decides it. */
const CONSEQUENCES: { id: string; label: string; records: string[]; pattern: RegExp }[] = [
	{
		id: 'key-persistence',
		label: 'key persistence',
		records: ['encryption-key-ring'],
		pattern: /\bring key|keys-never-persisted|key material|plaintext key/i,
	},
	{
		id: 'secret-logging',
		label: 'secret logging',
		records: [],
		pattern: /never-logged|logged request data|\blog omits|reaches the server-side log|redact/i,
	},
	{
		id: 'authn-authz',
		label: 'authentication and authorization',
		records: ['step-up-verification', 'mcp-authorization', 'oauth-sign-in', 'passwordless-auth', 'grant-requests'],
		pattern: /authori[sz]|authenticat|step-up|bearer|\bscope\b|admin-only|realm|csrf/i,
	},
	{
		id: 'per-user-quotas',
		label: 'per-user quotas and limiters',
		records: ['multi-source-aggregation', 'provider-routing'],
		pattern: /quota|limiter|rate-limit|allowance/i,
	},
	{
		id: 'tenant-isolation',
		label: 'tenant isolation',
		records: [],
		pattern: /another user|other user|cross-user|ownership|owned by|tenant/i,
	},
	{
		id: 'external-tool-approval',
		label: 'external tool approval',
		records: ['mcp-client', 'untrusted-content-boundary', 'deskbot-approval-gate'],
		pattern: /approval|approve|untrusted|egress|fingerprint|readOnlyHint|external tool/i,
	},
	{
		id: 'stale-security-state',
		label: 'security decisions on stale state',
		records: [],
		// Slice 8: "a stale value is never mistaken for authoritative security state" (the SWR record) fell
		// through to none; the rule now names security state read from a cache.
		pattern: /revoc|revoked|liveness|suspend|stale (?:session|grant|token)|security state/i,
	},
	{
		id: 'concurrent-durable-execution',
		label: 'concurrent durable execution',
		records: ['durable-step-execution', 'notification-outbox', 'job-scheduling'],
		pattern: /concurren|lease|outbox|idempot|\brac(e|ing)\b|lock/i,
	},
];

/**
 * Confirmed defects found outside the 251 findings, ruled by ApeDevil. They rank P0 when ruled a
 * release blocker and stay listed until the fix is on `main` and verified there.
 */
const CONFIRMED_DEFECTS: { key: string; ruling: string; status: string; done: string }[] = [
	{
		key: 'slice8:provider-error-logging',
		ruling:
			'P0 release blocker (ApeDevil, 2026-11-30): unsafe logging with potential credential disclosure; not evidence of a leak',
		status: 'fixed on the branch, not released',
		done: 'Failures are logged, traced, persisted and answered from a diagnostic built of permitted fields only (`errorDiagnostic`, `aiDiagnostic`); `AiError`, `DbError` and `CacheError` keep a safe message and a closed-shape code; chatbot and Desk orchestration, tool error records, proposal steps, job and delivery rows, retrieval events and the platform error hook converted; sentinel regression tests in `errors/diagnostic.test.ts`, `ai/errors.test.ts` and `chat-orchestrator.test.ts`.',
	},
];

/** Slice 6's targeted workstreams: named areas, by record. Planned, not started. */
const WORKSTREAMS: {
	id: string;
	title: string;
	records: string[];
	classes?: RemediationClass[];
	/** Authored gaps outside the 251 findings, each marked with the slice that observed it. */
	gaps?: string[];
}[] = [
	{ id: 'W1', title: 'Encryption key persistence', records: ['encryption-key-ring'] },
	{
		id: 'W2',
		title: 'Secret and sensitive-value logging',
		records: ['name-check', 'external-service-runtime', 'mcp-protocol-evolution'],
		gaps: [
			'Slice 7 observation, ruled a P0 release blocker in Slice 8 and corrected on the branch (see Release blockers): the chat orchestrator logged the raw provider error object; nearby paths persisted or showed raw provider, driver or peer text.',
		],
	},
	{
		id: 'W3',
		title: 'Per-user quotas and limiters',
		records: ['multi-source-aggregation', 'name-check', 'provider-routing'],
		gaps: [
			'Slice 7 observation (not one of the 251): the MCP authorization quota. `/api/mcp/3d` limits each authorized account per minute and per day, keyed by the Velociraptor user id (several clients of one user share one allowance; a shared host IP is never the quota identity). No test asserts the per-account keying, the daily allowance or the in-flight bound; `mcp-authorization` declares no invariant for it.',
		],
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
	consequence: string;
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
			consequence:
				CONSEQUENCES.find((c) => c.records.includes(record))?.id ??
				CONSEQUENCES.find((c) => c.pattern.test(text))?.id ??
				'none',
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
const consequenceRank = (e: Entry) => {
	const at = CONSEQUENCES.findIndex((c) => c.id === e.consequence);
	return at < 0 ? CONSEQUENCES.length : at;
};
/** The claim may be false right now: a confirmed defect, an ineffective test or a contradiction. */
const mayBeFalse = (e: Entry) => classRank(e.class) <= classRank('contradictory-invariant');
const priorityOf = (e: Entry) =>
	e.releaseBlocker
		? 'P0'
		: e.consequence !== 'none' && mayBeFalse(e)
			? 'P1'
			: e.consequence !== 'none'
				? 'P2'
				: classRank(e.class) <= classRank('incorrect-attribution')
					? 'P3'
					: 'P4';
/** Slice 6's domain-first priority, kept as history. */
const slice6PriorityOf = (e: Entry) =>
	e.releaseBlocker
		? 'P0'
		: e.domainRank <= 2 && classRank(e.class) <= classRank('contradictory-invariant')
			? 'P1'
			: e.domainRank <= 3 || classRank(e.class) <= classRank('incorrect-attribution')
				? 'P2'
				: 'P3';
entries.sort(
	(a, b) =>
		Number(b.releaseBlocker) - Number(a.releaseBlocker) ||
		priorityOf(a).localeCompare(priorityOf(b)) ||
		consequenceRank(a) - consequenceRank(b) ||
		classRank(a.class) - classRank(b.class) ||
		a.domainRank - b.domainRank ||
		a.key.localeCompare(b.key, 'en'),
);
const consequenceLabel = (id: string) => CONSEQUENCES.find((c) => c.id === id)?.label ?? '—';

const cell = (text: string) => text.replace(/\|/g, '\\|').replace(/\n/g, ' ');
const count = <T extends string>(values: T[]) =>
	values.reduce<Record<string, number>>((acc, value) => {
		acc[value] = (acc[value] ?? 0) + 1;
		return acc;
	}, {});

const byClass = count(entries.map((e) => e.class));
const byPriority = count(entries.map(priorityOf));
const lines: string[] = [
	'# Remediation register (POE Slice 6; re-prioritized by consequence in Slice 7)',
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
	'## By consequence',
	'',
	'What would go wrong if the claim were false, most harmful first (from the record, else the wording).',
	'',
	'| Consequence | Findings | Claim may be false now (defect, ineffective test, contradiction) |',
	'|---|---|---|',
	...[...CONSEQUENCES.map((c) => c.id), 'none'].map(
		(id) =>
			`| ${consequenceLabel(id)} | ${entries.filter((e) => e.consequence === id).length} | ${entries.filter((e) => e.consequence === id && mayBeFalse(e)).length} |`,
	),
	'',
	'## By priority',
	'',
	'P0 release blocker (a confirmed critical security defect, or an ineffective mandatory security gate) · P1 a named',
	'consequence and the claim may be false now · P2 a named consequence, unproven (a gap) · P3 no named consequence, an',
	'attribution error or worse · P4 the rest. Slice 6 ranked by risk domain first; its priority is kept per finding.',
	'',
	'| Priority | Findings | Slice 6 priority of the same findings | Fixed on the branch |',
	'|---|---|---|---|',
	...['P0', 'P1', 'P2', 'P3', 'P4'].map((p) => {
		const members = entries.filter((e) => priorityOf(e) === p);
		const before = Object.entries(count(members.map(slice6PriorityOf)))
			.sort()
			.map(([q, n]) => `${n} ${q}`)
			.join(', ');
		return `| ${p} | ${members.length} | ${before || '—'} | ${members.filter((e) => e.status === 'fixed').length} |`;
	}),
	'',
	'Fixed on the branch is not released: a fix counts once it is on `main` and deployed (release checklist).',
	'',
	'## Release blockers',
	'',
	'| Finding | Status | What was done |',
	'|---|---|---|',
	...entries.filter((e) => e.releaseBlocker).map((e) => `| \`${e.key}\` | ${e.status} | ${cell(e.why ?? '')} |`),
	...CONFIRMED_DEFECTS.map((d) => `| \`${d.key}\` | ${d.status} | ${cell(`${d.ruling}. ${d.done}`)} |`),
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
			...(w.gaps ?? []).map((gap) => `- ${cell(gap)}`),
			'',
		];
	}),
	'## All findings',
	'',
	'| Priority | Slice 6 | Finding | Consequence | Domain | Class | By | Status | Finding text (from the inventory) |',
	'|---|---|---|---|---|---|---|---|---|',
	...entries.map(
		(e) =>
			`| ${priorityOf(e)} | ${slice6PriorityOf(e)} | \`${e.key}\` | ${consequenceLabel(e.consequence)} | ${e.domain} | ${CLASS_LABEL[e.class]} | ${e.classifiedBy} | ${e.status} | ${cell(e.text)} |`,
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
