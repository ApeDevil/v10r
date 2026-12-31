/** Sends the scouts of the current run, a wave at a time: one Claude Code process each, with a browser and nothing else. */
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { CHECKOUT } from '../../scripts/local-world/world-places.ts';
import type { ScoutRole } from './role.ts';
import { currentRun, featureNamed, hasLogbook, keepCost, roleNamed } from './run-folder.ts';
import type { ScoutCost } from './scout.ts';

const CHEAPEST_MODEL = 'haiku';
const DEADLINE_MS = 15 * 60 * 1000;
const BROWSER = 'scout-browser';
const BROWSER_TOOL = `mcp__${BROWSER}__`;

const { values: asked } = parseArgs({
	options: { model: { type: 'string', default: CHEAPEST_MODEL }, only: { type: 'string' } },
});
const run = currentRun();
const feature = featureNamed(run.feature);
const chosen = asked.only ? [roleNamed(feature, asked.only)] : feature.roles;
const roles = chosen.filter(({ name }) => !hasLogbook(run, name));
const instructions = readFileSync(join(import.meta.dirname, 'instructions.md'), 'utf8');

interface Told {
	type: string;
	subtype?: string;
	tools?: string[];
	is_error?: boolean;
	result?: string;
	modelUsage?: Record<
		string,
		{ inputTokens: number; cacheCreationInputTokens: number; cacheReadInputTokens: number; outputTokens: number }
	>;
}

function askClaude(role: ScoutRole): Promise<Told[]> {
	const browser = { command: 'bun', args: ['run', join(import.meta.dirname, 'scout-browser.ts'), role.name] };
	const args = [
		...['--print', 'Begin.', '--output-format', 'json', '--verbose', '--no-session-persistence'],
		...['--model', asked.model, '--system-prompt', instructions, '--setting-sources', ''],
		...['--strict-mcp-config', '--mcp-config', JSON.stringify({ mcpServers: { [BROWSER]: browser } })],
		...['--tools', '', '--allowedTools', `${BROWSER_TOOL}*`],
	];
	return new Promise((resolve, reject) => {
		const claude = spawn('claude', args, { cwd: CHECKOUT, stdio: ['ignore', 'pipe', 'inherit'], timeout: DEADLINE_MS });
		let output = '';
		claude.stdout.on('data', (chunk) => {
			output += chunk;
		});
		claude.on('error', reject);
		claude.on('close', () => {
			try {
				resolve(JSON.parse(output));
			} catch {
				reject(new Error(`${role.name} ended without an answer: ${output.slice(0, 500)}`));
			}
		});
	});
}

function costOf(told: Told, seconds: number): ScoutCost {
	const tokens = { fresh: 0, cached: 0, written: 0 };
	for (const used of Object.values(told.modelUsage ?? {})) {
		tokens.fresh += used.inputTokens + used.cacheCreationInputTokens;
		tokens.cached += used.cacheReadInputTokens;
		tokens.written += used.outputTokens;
	}
	return { model: Object.keys(told.modelUsage ?? {}).join(', '), tokens, seconds };
}

async function send(role: ScoutRole): Promise<void> {
	const began = performance.now();
	const told = await askClaude(role);
	const otherTools = told.flatMap(({ tools = [] }) => tools).filter((tool) => !tool.startsWith(BROWSER_TOOL));
	if (otherTools.length > 0) throw new Error(`${role.name} had more than a browser: ${otherTools.join(', ')}`);
	const end = told.findLast(({ type }) => type === 'result');
	if (!end || end.is_error || !hasLogbook(run, role.name))
		throw new Error(`${role.name} did not finish: ${end?.result ?? end?.subtype ?? 'no result'}`);
	const seconds = Math.round((performance.now() - began) / 1000);
	keepCost(run, role.name, costOf(end, seconds));
	console.log(`✓ ${role.name} (${seconds} s)`);
}

let failed = 0;
for (const wave of [...new Set(roles.map((role) => role.wave))].sort((a, b) => a - b)) {
	const sent = await Promise.allSettled(roles.filter((role) => role.wave === wave).map(send));
	for (const outcome of sent) {
		if (outcome.status === 'fulfilled') continue;
		failed++;
		console.log(`✗ ${outcome.reason instanceof Error ? outcome.reason.message : outcome.reason}`);
	}
}
console.log('Read what they noticed: bun run scouts:notes');
process.exit(failed > 0 ? 1 : 0);
