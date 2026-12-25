/**
 * The planner's contracts (discovery → selection → assembly) and the adversarial
 * fixtures, on the committed registry through the tool both MCP transports serve. A passing
 * suite here is necessary, not sufficient: the composition benchmark measures plan quality, and
 * a fresh evaluation the implementation was never tuned against measures generalization.
 */
import { describe, expect, it } from 'vitest';
import { REGISTRY } from '../src/lib/server/patterns/registry.ts';
import { compositionCondition, graphOf, needCondition } from './pattern-graph.ts';
import { assemble, discover, select } from './planner.ts';
import { recommendPlan } from './query.ts';
import manifest from './reconciliation/manifest.json';

const plan = (args: Record<string, unknown>) => recommendPlan(REGISTRY, args);
const steps = (text: string) =>
	[...text.matchAll(/^### \d+\. (?:Implement|Perform)[^:]*: .*\(`([a-z0-9-]+)`\)/gm)].map((match) => match[1]);
const section = (text: string, heading: string) => text.split(`## ${heading}`)[1]?.split('\n## ')[0] ?? '';
const graph = graphOf(REGISTRY);

describe('discovery: what matched, by evidence class', () => {
	it('tells a name, a declared capability and a keyword apart', () => {
		expect(discover(REGISTRY, 'rate limiting')[0]).toMatchObject({
			id: 'rate-limiting',
			evidence: 'name',
			exact: true,
		});
		const grounded = discover(REGISTRY, 'grounded answers')[0];
		expect(grounded).toMatchObject({ id: 'layered-rag', evidence: 'capability' });
		// The literal capability first; "rag" also fits, through the "grounded answers" synonym group.
		expect(grounded.matched).toEqual(['grounded answers', 'rag']);
		const magic = discover(REGISTRY, 'magic link login');
		// The login forms declare "passwordless login", which the lexicon files as BROADER than a magic
		// link: context, so it never completes their capability; the literal owner keeps it.
		expect(magic.find((candidate) => candidate.id === 'auth-forms')?.evidence).not.toBe('capability');
		expect(magic.find((candidate) => candidate.id === 'passwordless-auth')?.evidence).toBe('capability');
	});
});

describe('selection: one record or an explicit ambiguity', () => {
	it('a declared capability outranks a louder keyword match', () => {
		const selection = select(REGISTRY, 'magic link login');
		expect(selection).toMatchObject({ status: 'selected', chosen: { id: 'passwordless-auth' } });
	});

	it('light records are eligible: every record is reachable by its title', () => {
		for (const record of REGISTRY.patterns) {
			const selection = select(REGISTRY, record.title);
			expect(selection.status === 'selected' && selection.chosen.id, record.id).toBe(record.id);
		}
	});

	it('an ambiguous request returns candidates, a reason and a recovery call — and adopts nothing for it', () => {
		const selection = select(REGISTRY, 'notifications');
		expect(selection.status).toBe('ambiguous');
		if (selection.status !== 'ambiguous') return;
		expect(selection.candidates.length).toBeGreaterThan(1);
		const text = plan({ capabilities: ['notifications'] }).text;
		expect(text).toContain('**ambiguous**, nothing adopted for it');
		expect(text).toContain('call again with "ids" naming the one you mean');
	});

	it.each([
		['a word that is only part of a longer name', 'monitoring', 'ai-cost-monitoring'],
		['a keyword two unrelated records carry', 'what should happen when there is a conflict', 'dynamic-attributes'],
		['a keyword beside a record that fits the short request as well', 'nodes and edges', 'graph-modeling'],
		['a name another record outranks', 'notification settings and channels', 'notification-channels'],
		['a named part whose dependent fits the rest', 'workspace on a phone', 'desk-workspace'],
	])('%s stays open: "%s"', (_, request, leader) => {
		const selection = select(REGISTRY, request);
		expect(selection.status).toBe('ambiguous');
		if (selection.status !== 'ambiguous') return;
		expect(selection.candidates[0].id).toBe(leader);
		expect(selection.candidates.length).toBeGreaterThan(1);
	});

	it('words scattered over a record never own a request, however many of them match', () => {
		for (const request of ['key setup', 'processing chain', 'charting library wrapper', 'save draft'])
			expect(select(REGISTRY, request).status, request).toBe('insufficient');
	});

	it('a record whose whole name or capability is said is still picked beside a similar one', () => {
		for (const [request, id] of [
			['rate limiting an API endpoint', 'rate-limiting'],
			['redis cache', 'hierarchical-cache'],
			['snackbar', 'toasts'],
			['three.js in SvelteKit', 'threlte-integration'],
		])
			expect(select(REGISTRY, request), request).toMatchObject({ status: 'selected', chosen: { id } });
	});

	it('no runner-up is adopted because its score is close', () => {
		// "hosted mcp": the MCP App provider scores close behind; only the exact record is a root.
		const text = plan({ capabilities: ['hosted mcp'] }).text;
		expect(steps(text)).toEqual(['rate-limiting', 'hosted-mcp']);
		expect(text).not.toContain('`mcp-app-provider`');
	});
});

describe('exact-id planning', () => {
	it('plans canonical ids in one deterministic call, whatever their order', () => {
		const a = plan({ ids: ['mcp-authorization', 'hosted-mcp'] });
		const b = plan({ ids: ['hosted-mcp', 'mcp-authorization'] });
		expect(a.ok).toBe(true);
		expect(a.text).toBe(b.text);
		// Shared parts appear once, with every reason kept.
		expect(steps(a.text).filter((id) => id === 'rate-limiting')).toHaveLength(1);
		expect(a.text).toMatch(
			/`hosted-mcp` builds on it; `mcp-authorization` builds on it|`mcp-authorization` builds on it; `hosted-mcp` builds on it/,
		);
	});

	it('adds nothing outside the adoption closure of the ids', () => {
		for (const id of ['layered-rag', 'hosted-mcp', 'agentic-parametric-modeling', 'url-search-state']) {
			expect(steps(plan({ ids: [id] }).text).sort()).toEqual([...graph.adopt([id]).steps].sort());
		}
	});

	it('rejects or reports unknown ids — retired ids are never aliased', () => {
		// A retired id, read from the reconciliation manifest rather than written here.
		const retired = manifest.entries.find((entry) => entry.previousId !== entry.target)?.previousId as string;
		expect(graph.byId.has(retired)).toBe(false);
		const alone = plan({ ids: [retired] });
		expect(alone.ok).toBe(false);
		if (!alone.ok) expect(alone.diag).toBe('not_found');
		const mixed = plan({ ids: ['hosted-mcp', 'no-such-record'] });
		expect(mixed.ok).toBe(true);
		expect(mixed.text).toContain('`no-such-record` — **unknown id**');
		expect(steps(mixed.text)).toEqual(['rate-limiting', 'hosted-mcp']);
	});

	it('ids and capabilities plan together; a capability that selects an id already named merges into it', () => {
		const text = plan({ ids: ['hosted-mcp'], capabilities: ['hosted mcp', 'background jobs'] }).text;
		expect(text).toContain('requested (by id, "hosted mcp")');
		expect(steps(text)).toContain('job-scheduling');
	});
});

describe('explicit requests and optional constituents', () => {
	it('an explicitly requested optional constituent is adopted, and its optional relationship stays visible', () => {
		const text = plan({ capabilities: ['grounded answers', 'graph rag'] }).text;
		expect(steps(text)).toEqual(['graph-rag', 'layered-rag']);
		expect(text).toContain('requested ("graph rag"); also an optional part of `layered-rag`');
	});

	it('a satisfied condition on an optional constituent does not select it', () => {
		const condition = compositionCondition('layered-rag', 'graph-rag');
		const text = plan({ ids: ['layered-rag'], conditions: [{ id: condition, state: 'satisfied' }] }).text;
		expect(steps(text)).toEqual(['layered-rag']);
		expect(text).toContain(`\`${condition}\`: satisfied, applies but not selected`);
		const selected = plan({ ids: ['layered-rag'], select: ['graph-rag'] }).text;
		expect(steps(selected)).toEqual(['graph-rag', 'layered-rag']);
		expect(selected).toContain('optional part of `layered-rag`, selected by the caller');
	});

	it('a satisfied condition on a conditional constituent makes it required; a decision keyed by the constituent settles nothing', () => {
		const condition = compositionCondition('asset-production-pipeline', 'hosted-mcp');
		const open = plan({ ids: ['asset-production-pipeline'] }).text;
		expect(steps(open)).not.toContain('hosted-mcp');
		expect(open).toContain('**Open decisions**');
		const settled = plan({
			ids: ['asset-production-pipeline'],
			conditions: [{ id: condition, state: 'satisfied' }],
		}).text;
		expect(steps(settled)).toContain('hosted-mcp');
		expect(settled).toContain(`required because \`${condition}\` is satisfied`);
		const wrongKey = plan({
			ids: ['asset-production-pipeline'],
			conditions: [{ id: 'hosted-mcp', state: 'satisfied' }],
		});
		expect(steps(wrongKey.text)).not.toContain('hosted-mcp');
		expect(wrongKey.text).toContain('Condition `hosted-mcp` is not met by this plan (ignored).');
	});

	it('conditional infrastructure stays conditional, with its condition', () => {
		const text = plan({ ids: ['stale-while-revalidate'] }).text;
		expect(section(text, 'Infrastructure')).toMatch(/Conditional .*key-value-store \(when /);
		expect(section(text, 'Infrastructure')).not.toMatch(/Required: key-value-store/);
		const kv = needCondition('stale-while-revalidate', 'key-value-store');
		const settled = plan({ ids: ['stale-while-revalidate'], conditions: [{ id: kv, state: 'satisfied' }] }).text;
		expect(section(settled, 'Infrastructure')).toMatch(/Required: key-value-store/);
	});
});

describe('target fitness', () => {
	it('an equivalent existing prerequisite is satisfied, not built again, and brings its own needs', () => {
		const text = plan({ ids: ['hosted-mcp'], target_has: ['rate-limiting'] }).text;
		expect(steps(text)).toEqual(['hosted-mcp']);
		expect(section(text, 'Already satisfied by the target (not built again)')).toContain('`rate-limiting`');
		expect(section(text, 'Infrastructure')).toContain('Required: none beyond the app runtime.');
	});

	it('missing mandatory infrastructure blocks the step and names what stands on it', () => {
		// The limiter's shared store is mandatory once its condition holds (more than one instance, a global cap).
		const global = { id: needCondition('rate-limiting', 'key-value-store'), state: 'satisfied' };
		const text = plan({ ids: ['hosted-mcp'], target_lacks: ['key-value-store'], conditions: [global] }).text;
		expect(text).toContain('1 blocked');
		expect(section(text, 'Blocked')).toContain(
			'`rate-limiting` needs key-value-store, which the target lacks; affects `hosted-mcp`',
		);
	});

	it('missing information is unknown, not absent', () => {
		const unknown = plan({ ids: ['hosted-mcp'] }).text;
		expect(unknown).toContain('target not described: every need is unknown for it');
		expect(unknown).not.toContain('blocked');
		const partial = plan({ ids: ['hosted-mcp'], target_infra: ['postgres'] }).text;
		expect(partial).toMatch(/key-value-store \(when [^)]*; from `rate-limiting`; unknown for the target — check\)/);
		expect(partial).not.toContain('Blocked');
	});

	it('conflicting exclusions are reported, never resolved silently', () => {
		const text = plan({ ids: ['hosted-mcp'], exclude: ['rate-limiting'] }).text;
		expect(section(text, 'Conflicts')).toContain('`rate-limiting` is excluded but `hosted-mcp` builds on it');
		expect(steps(text)).toEqual(['hosted-mcp']);
		const harmless = plan({ ids: ['layered-rag'], exclude: ['graph-rag'] }).text;
		expect(harmless).not.toContain('## Conflicts');
		expect(harmless).toContain('**Excluded by the caller** (nothing requires them): `graph-rag`');
	});

	it('a pin is preserved, and a conditional pin never prints as unconditional', () => {
		expect(plan({ ids: ['database-branch-refresh'] }).text).toMatch(/relational-db \(pinned to postgres/);
		for (const record of REGISTRY.patterns) {
			const text = plan({ ids: [record.id] }).text;
			for (const need of assemble(REGISTRY, {
				roots: new Map([[record.id, ['id']]]),
				conditions: new Map(),
				selected: new Set(),
				excluded: new Set(),
				target: { provides: null, lacks: new Set(), existing: new Set() },
			}).needs) {
				for (const pin of need.need.pins.filter((entry) => entry.conditional)) {
					expect(text, record.id).toContain(`pinned to ${pin.technology} only when`);
				}
			}
		}
	});
});

describe('semantics per kind and explainability', () => {
	it('a principle is applied, never a step; a workflow is performed', () => {
		const principle = REGISTRY.patterns.find((record) => record.kind === 'principle')?.id as string;
		const text = plan({ ids: [principle, 'hosted-mcp'] }).text;
		expect(steps(text)).not.toContain(principle);
		expect(section(text, 'Principles (constrain the work; never steps)')).toContain(`\`${principle}\` — requested`);
		const workflow = REGISTRY.patterns.find((record) => record.kind === 'workflow')?.id as string;
		expect(plan({ ids: [workflow] }).text).toMatch(new RegExp(`Perform \\(a workflow[^\\n]*\\(\`${workflow}\`\\)`));
	});

	it('every step says why it is there; specializations name their generalization', () => {
		const text = plan({ ids: ['agentic-parametric-modeling'] }).text;
		const blocks = text.split('\n### ').slice(1);
		for (const block of blocks) expect(block).toMatch(/\nWhy: .+\./);
		expect(text).toContain('Specializes `asset-production-engine`');
		expect(steps(text)).not.toContain('asset-production-engine');
	});

	it('compact by default within the token budget, full on request, never cut mid-step', () => {
		const ids = ['agentic-architecture', 'layered-rag', 'agentic-parametric-modeling', 'architecture-engineering'];
		const compact = plan({ ids }).text;
		const full = plan({ ids, detail: 'full' }).text;
		expect(compact.length).toBeLessThan(full.length);
		expect(compact.length / 4).toBeLessThan(10_000);
		expect(full.length / 4).toBeLessThan(10_000);
		expect(steps(compact)).toEqual(steps(full));
	});
});

describe('Slice 4.1: evidence that may adopt, and recovery when none does', () => {
	it("a technical synonym of a record's own name selects it, and says so", () => {
		const selection = select(REGISTRY, 'throttle my API');
		expect(selection).toMatchObject({ status: 'selected', chosen: { id: 'rate-limiting', evidence: 'name' } });
	});

	it('a narrower product word finds the record first but never names it', () => {
		// "face id" is a platform authenticator, filed NARROWER than passkeys: discovery, not ownership.
		const passkeys = discover(REGISTRY, 'sign in with face id')[0];
		expect(passkeys).toMatchObject({ id: 'passkeys' });
		expect(passkeys.evidence).not.toBe('name');
		expect(passkeys.synonyms.length).toBeGreaterThan(0);
		expect(select(REGISTRY, 'sign in with face id').status).not.toBe('selected');
	});

	it('a word of a synonym phrase never stands in for an unrelated word', () => {
		// "rate limiting" ≡ "request quota" as a phrase; a record that merely says "request" gains nothing.
		for (const candidate of discover(REGISTRY, 'rate limiting an API endpoint')) {
			expect(candidate.synonyms.some((use) => use.endsWith('→ request'))).toBe(false);
		}
	});

	it('description-only evidence never adopts: candidates and recovery instead', () => {
		const selection = select(REGISTRY, 're-verify before deleting the account');
		expect(selection.status).toBe('insufficient');
		if (selection.status !== 'insufficient') return;
		expect(selection.candidates.map((c) => c.id)).toContain('step-up-verification');
		const text = plan({ capabilities: ['re-verify before deleting the account'] }).text;
		expect(text).toContain('**not enough evidence**, nothing adopted for it');
		expect(text).toContain('`step-up-verification`');
		expect(steps(text)).toEqual([]);
	});

	it('the passkeys record no longer owns step-up: its own record does, with its shared store conditional on more than one instance', () => {
		expect(select(REGISTRY, 'step-up totp')).toMatchObject({
			status: 'selected',
			chosen: { id: 'step-up-verification' },
		});
		const needs = graph.needs('step-up-verification');
		expect(needs.find((need) => need.need === 'key-value-store')?.level).toBe('conditional');
		expect(graph.needs('passkeys').some((need) => need.need === 'key-value-store')).toBe(false);
	});

	it('semantic candidates are offered, never adopted, and resolve to current ids only', () => {
		const semantic = [
			{ id: 'optimistic-mutation', similarity: 0.71 },
			{ id: 'no-such-record', similarity: 0.7 },
		];
		const all = discover(REGISTRY, 'make it feel snappier when people click save', Number.POSITIVE_INFINITY, semantic);
		expect(all.some((c) => c.id === 'no-such-record')).toBe(false);
		const selection = select(REGISTRY, 'make it feel snappier when people click save', semantic);
		expect(selection.status).not.toBe('selected');
		if (selection.status === 'selected' || selection.status === 'unmatched') return;
		expect(selection.candidates.map((c) => c.id)).toContain('optimistic-mutation');
	});
});

describe('Slice 4.1 corrections: capability ownership', () => {
	it('consuming third-party MCP servers never adopts the modeling record or the registry server', () => {
		for (const request of [
			'make the assistant agentic and let it use tools from third-party MCP servers',
			'use tools from third-party MCP servers',
		]) {
			const selection = select(REGISTRY, request);
			const adopted = selection.status === 'selected' ? selection.chosen.id : null;
			expect(adopted, request).not.toBe('agentic-parametric-modeling');
			expect(adopted, request).not.toBe('pattern-mcp');
			expect(steps(plan({ capabilities: [request] }).text), request).not.toContain('agentic-parametric-modeling');
		}
	});

	it('the modeling record declares modeling capabilities, not generic MCP service ownership', () => {
		const record = REGISTRY.patterns.find((pattern) => pattern.id === 'agentic-parametric-modeling');
		expect(record?.capabilities).not.toContain('mcp server');
		expect(record?.capabilities).not.toContain('mcp app');
		// Its MCP dependence stays in the graph: it builds on hosted MCP, an MCP App is optional.
		expect(record?.builds_on.map((edge) => edge.id)).toContain('hosted-mcp');
		expect(record?.composes.find((edge) => edge.id === 'mcp-app-provider')?.level).toBe('optional');
	});
});
