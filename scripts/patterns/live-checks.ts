/**
 * Live checks (POE Slice 5): read-only probes of a deployment, recorded in the ledger's `live` lane.
 *
 *   bun run patterns:live                       probe https://www.v10r.dev and record the results
 *   bun run patterns:live --origin http://localhost:5173 --deployment "branch dev server"
 *
 * Every probe is an unauthenticated GET or an MCP `initialize` that the endpoint refuses: nothing is
 * created, changed or billed, and no credential is used. The procedure and what each check means:
 * docs/blueprint/architecture/pattern-ontology-engineering/live-checks.md.
 *
 * A result is about the deployment that answered, never about a branch: its content identity is the
 * deployment's, so against today's files it is reported as a deployment result, not as current proof.
 * An endpoint that cannot be reached is recorded as `unavailable`, never as a pass or a failure. The
 * recorder replaces only `live`-lane observations of the checks it ran; other lanes are untouched.
 */
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import {
	globalEvidenceId,
	LEDGER_FORMAT,
	type LedgerObservation,
	type VerificationLedger,
} from '../../pattern-library/evidence/evidence-model.ts';
import { authoredRegistry, declaredEvidence } from './evidence-inputs.ts';

const ROOT = join(import.meta.dirname, '..', '..');
const LEDGER = join(ROOT, 'pattern-library', 'evidence', 'verification-ledger.json');
const args = process.argv.slice(2);
const option = (name: string) => {
	const index = args.indexOf(name);
	return index >= 0 ? args[index + 1] : undefined;
};
const ORIGIN = option('--origin') ?? 'https://www.v10r.dev';

type Assertion = [ok: boolean, what: string];
interface Probe {
	record: string;
	evidence: string;
	path: string;
	run(origin: string): Promise<{ assertions: Assertion[]; deploymentHint?: string }>;
}

const INITIALIZE = JSON.stringify({
	jsonrpc: '2.0',
	id: 1,
	method: 'initialize',
	params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'v10r-live-check', version: '1' } },
});

/** An unauthenticated initialize: the endpoint must refuse it with a Bearer challenge whose metadata resolves. */
async function challenge(origin: string, path: string, scope?: string) {
	const response = await fetch(`${origin}${path}`, {
		method: 'POST',
		headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' },
		body: INITIALIZE,
	});
	const header = response.headers.get('www-authenticate') ?? '';
	const metadataUrl = /resource_metadata="([^"]+)"/.exec(header)?.[1];
	const assertions: Assertion[] = [
		[response.status === 401, `POST ${path} without a token answers 401 (got ${response.status})`],
		[/^Bearer\b/.test(header), 'the challenge is a Bearer challenge'],
		[Boolean(metadataUrl), 'the challenge names resource_metadata'],
	];
	if (scope) assertions.push([header.includes(`scope="${scope}"`), `the challenge names the scope ${scope}`]);
	if (metadataUrl) {
		const metadata = await fetch(metadataUrl).then((r) =>
			r.ok ? (r.json() as Promise<Record<string, unknown>>) : null,
		);
		assertions.push(
			[
				Boolean(metadata && typeof metadata.resource === 'string'),
				'the protected-resource metadata names its resource',
			],
			[
				Boolean(metadata && Array.isArray(metadata.authorization_servers) && metadata.authorization_servers.length > 0),
				'the metadata names an authorization server',
			],
		);
	}
	return { assertions, deploymentHint: response.headers.get('x-vercel-id') ?? undefined };
}

const PROBES: Probe[] = [
	{
		record: 'agentic-parametric-modeling',
		evidence: 'live-3d-account',
		path: '/api/mcp/3d',
		run: (origin) => challenge(origin, '/api/mcp/3d', 'mcp:3d:use'),
	},
	{
		record: 'mcp-authorization',
		evidence: 'live-discovery',
		path: '/.well-known/oauth-authorization-server/api/auth',
		async run(origin) {
			// Discovery as a client does it: challenge → protected-resource metadata → issuer → RFC 8414 metadata.
			const guarded = await challenge(origin, '/api/mcp/3d', 'mcp:3d:use');
			const resource = (await fetch(`${origin}/.well-known/oauth-protected-resource/api/mcp/3d`).then((r) =>
				r.ok ? r.json() : null,
			)) as { authorization_servers?: string[] } | null;
			const issuer = resource?.authorization_servers?.[0];
			const issuerPath = issuer ? new URL(issuer).pathname.replace(/\/$/, '') : '';
			const response = issuer
				? await fetch(`${new URL(issuer).origin}/.well-known/oauth-authorization-server${issuerPath}`)
				: null;
			const metadata = response?.ok ? ((await response.json()) as Record<string, unknown>) : null;
			const methods = metadata?.code_challenge_methods_supported;
			return {
				assertions: [
					...guarded.assertions,
					[Boolean(issuer), 'the guarded resource names an authorization server'],
					[
						response?.status === 200,
						`GET the issuer's RFC 8414 metadata answers 200 (got ${response?.status ?? 'no request'})`,
					],
					[metadata?.issuer === issuer, 'the metadata names the same issuer'],
					[
						typeof metadata?.authorization_endpoint === 'string' && typeof metadata?.token_endpoint === 'string',
						'it names the authorization and token endpoints',
					],
					[Array.isArray(methods) && methods.includes('S256'), 'it supports S256 PKCE'],
				],
				deploymentHint: response?.headers.get('x-vercel-id') ?? guarded.deploymentHint,
			};
		},
	},
	{
		record: 'agent-to-agent',
		evidence: 'live-agent-card',
		path: '/.well-known/agent-card.json',
		async run(origin) {
			const response = await fetch(`${origin}/.well-known/agent-card.json`);
			const card = response.ok ? ((await response.json()) as Record<string, unknown>) : null;
			const interfaces = card?.supportedInterfaces ?? card?.url;
			return {
				assertions: [
					[response.status === 200, `GET the agent card answers 200 (got ${response.status})`],
					[typeof card?.name === 'string' && typeof card?.version === 'string', 'the card has a name and a version'],
					[Boolean(interfaces), 'the card names an interface URL'],
					[Array.isArray(card?.skills) && (card?.skills as unknown[]).length > 0, 'the card lists at least one skill'],
				],
				deploymentHint: response.headers.get('x-vercel-id') ?? undefined,
			};
		},
	},
];

const registry = authoredRegistry(ROOT);
const declared = new Map(declaredEvidence(ROOT, registry).map((entry) => [entry.ref, entry]));
const ledger: VerificationLedger = existsSync(LEDGER)
	? (JSON.parse(readFileSync(LEDGER, 'utf8')) as VerificationLedger)
	: { format: LEDGER_FORMAT, note: '', observations: [] };
const deploymentLabel = option('--deployment') ?? (ORIGIN === 'https://www.v10r.dev' ? 'production' : ORIGIN);

for (const probe of PROBES) {
	const ref = globalEvidenceId(probe.record, probe.evidence);
	const entry = declared.get(ref);
	if (!entry) throw new Error(`${ref} is not declared in the registry`);
	let assertions: Assertion[] = [];
	let hint: string | undefined;
	let unreachable: string | undefined;
	try {
		({ assertions, deploymentHint: hint } = await probe.run(ORIGIN));
	} catch (cause) {
		unreachable = String(cause);
	}
	const failed = assertions.filter(([ok]) => !ok).map(([, what]) => what);
	const deployment = `${deploymentLabel}${hint ? ` (x-vercel-id ${hint})` : ''}`;
	const observation: LedgerObservation = {
		evidence: ref,
		record: entry.record,
		kind: entry.kind,
		lane: 'live',
		result: unreachable ? 'unavailable' : failed.length > 0 ? 'failed' : 'passed',
		counts: {
			passed: assertions.length - failed.length,
			failed: failed.length,
			expectedFailures: 0,
			unexpectedPasses: 0,
			skipped: 0,
			missing: 0,
		},
		missing: [],
		failures: unreachable ? [] : failed,
		covers: entry.covers,
		declaredEnvironments: entry.environments,
		observed: {
			runner: 'scripts/patterns/live-checks.ts',
			runtime: `bun ${Bun.version}`,
			platform: `${process.platform}-${process.arch}`,
			// Observed, not copied: the environment is what answered.
			environments: unreachable ? [] : [ORIGIN === 'https://www.v10r.dev' ? 'production' : 'other-deployment'],
			endpoint: `${ORIGIN}${probe.path}`,
			deployment,
		},
		executedAt: new Date().toISOString(),
		// The deployment's identity, never the branch's: a deployment result cannot pass as current proof.
		contentIdentity: createHash('sha256')
			.update(`deployment\u0000${ORIGIN}\u0000${deploymentLabel}`)
			.digest('hex')
			.slice(0, 32),
		packages: {},
		invariantDigests: {},
		provenance: {
			by: process.env.CLAUDE_CODE_REMOTE === 'true' ? 'cloud' : 'local',
			command: `bun run patterns:live --origin ${ORIGIN}`,
		},
		...(unreachable ? { limitation: `unreachable: ${unreachable}` } : {}),
	};
	ledger.observations = [
		...ledger.observations.filter((o) => !(o.evidence === ref && o.lane === 'live')),
		observation,
	].sort((a, b) => (a.evidence === b.evidence ? a.lane.localeCompare(b.lane) : a.evidence.localeCompare(b.evidence)));
	console.log(
		`${ref}: ${observation.result}${failed.length > 0 ? ` — ${failed.join('; ')}` : ''}${unreachable ? ` — ${unreachable}` : ''}`,
	);
}

writeFileSync(LEDGER, `${JSON.stringify(ledger, null, '\t')}\n`);
console.log('recorded in the live lane; run `bun run patterns:evidence --derive` to regenerate the projection');
