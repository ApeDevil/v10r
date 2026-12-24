import { globSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const read = (path: string) => readFileSync(path, 'utf8');
const importsFrom = (source: string, name: string, specifier: RegExp) =>
	[...source.matchAll(/import\s+(?:type\s+)?\{([^}]*)\}\s+from\s+'([^']+)'/g)].some(
		([, names, from]) =>
			specifier.test(from) && names.split(',').some((entry) => entry.trim().replace(/^type\s+/, '') === name),
	);

const DOORS: { door: string; path: string; owner: string; from: RegExp }[] = [
	{
		door: 'AG-UI',
		path: 'src/routes/api/ai/ag-ui/deskbot/+server.ts',
		owner: 'orchestrateChat',
		from: /ai\/chat-orchestrator/,
	},
	{
		door: 'WebMCP catalogue',
		path: 'src/lib/client-actions/webmcp.ts',
		owner: 'TOOL_MANIFEST',
		from: /types\/ai-tools/,
	},
	{ door: 'WebMCP runner', path: 'src/lib/client-actions/webmcp.ts', owner: 'ClientActionRunner', from: /\.\/runner/ },
	{
		door: 'A2A client approval',
		path: 'src/lib/server/ai/tools/delegate-review.ts',
		owner: 'issueApprovalRequest',
		from: /proposals\/approval-issue/,
	},
	{
		door: 'MCP client projection',
		path: 'src/lib/server/ai/mcp-client/projection.ts',
		owner: 'wrapUntrusted',
		from: /untrusted-content/,
	},
	{
		door: 'OpenTelemetry',
		path: 'src/lib/server/ai/trace/gen-ai-spans.ts',
		owner: 'TurnTrace',
		from: /types\/turn-trace/,
	},
];

describe('every agentic door ends in an existing owner', () => {
	it.each(DOORS)('$door imports $owner', ({ path, owner, from }) => {
		expect(importsFrom(read(path), owner, from)).toBe(true);
	});

	it('the import scan bites: a door that names another module is not accepted', () => {
		expect(
			importsFrom("import { orchestrateChat } from './second-orchestrator';", 'orchestrateChat', DOORS[0].from),
		).toBe(false);
	});

	it('one module runs the agent loop with tools, and one declares the tool catalogue', () => {
		const sources = globSync('src/**/*.ts').filter((path) => !path.endsWith('.test.ts'));
		const matching = (test: (source: string) => boolean) => sources.filter((path) => test(read(path)));
		expect(matching((source) => importsFrom(source, 'streamText', /^ai$/) && /\btools\b\s*[:,]/.test(source))).toEqual([
			'src/lib/server/ai/chat-orchestrator.ts',
		]);
		expect(matching((source) => /\bconst TOOL_MANIFEST\b/.test(source))).toEqual(['src/lib/types/ai-tools.ts']);
	});
});

describe('the technology matrix grades maturity separately', () => {
	const summary = read('docs/blueprint/architecture/agentic-architecture/matrix.md')
		.split('## Summary')[1]
		.split('\n## ')[0];
	const rows = summary
		.split('\n')
		.filter((line) => line.startsWith('|'))
		.map((line) =>
			line
				.split('|')
				.slice(1, -1)
				.map((cell) => cell.trim()),
		);
	const [header, , ...technologies] = rows;

	it('every technology has its own upstream, SDK and v10r grade, a decision and a reassessment trigger', () => {
		expect(header).toEqual([
			'Technology',
			'Responsibility',
			'Spec / version',
			'Upstream',
			'SDK',
			'v10r',
			'Decision',
			'Reassess when',
		]);
		expect(technologies.length).toBeGreaterThan(20);
		for (const row of technologies) {
			expect(row, row[0]).toHaveLength(header.length);
			expect(row.slice(3).filter((cell) => cell === '')).toEqual([]);
		}
	});

	it('an implementation grade is one of the declared levels, and never proven', () => {
		for (const [technology, , , , , implementation] of technologies) {
			expect(implementation, technology).toMatch(
				/^(Shipped|Built|Experiment|Planned|None|Measured only|—|Python a2a-sdk)/,
			);
			expect(implementation, technology).not.toMatch(/proven/i);
		}
	});
});
