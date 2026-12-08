/**
 * Write, check or zip the ChatGPT plugin packages of the experience-tool distributions
 * (`#lib/server/mcp/experiences/plugin-packages.ts` is the one source; #62):
 *
 *   bun run mcp:plugin:build              # write mcp/chatgpt-plugin/<distribution>/ (commit the result)
 *   bun run mcp:plugin:check              # fail if a committed package differs from the source
 *   bun run mcp:plugin:zip velociraptor   # mcp/chatgpt-plugin/velociraptor.zip, ready to upload
 *
 * The ZIP holds the package at its root: plugin.json, mcp.json, the onboarding skill and the
 * shared icons from mcp/chatgpt-plugin/assets/ (`bun run mcp:plugin:icons` draws them).
 */
import { execFileSync, spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import {
	PACKAGED_DISTRIBUTIONS,
	type PackagedDistributionId,
	packageFileText,
	pluginPackage,
} from '#lib/server/mcp/experiences/plugin-packages.ts';

const ROOT = join(import.meta.dir, '../..');
const PLUGIN_DIR = join(ROOT, 'mcp/chatgpt-plugin');

/** JSON as the repository's formatter writes it, so `biome ci` and `--check` agree on the bytes. */
function formatted(path: string, text: string): string {
	if (!path.endsWith('.json')) return text;
	const result = spawnSync('bunx', ['biome', 'format', `--stdin-file-path=${path}`], { cwd: ROOT, input: text });
	if (result.status !== 0) throw new Error(`biome format ${path}: ${result.stderr}`);
	return result.stdout.toString();
}

function files(id: PackagedDistributionId): [string, string][] {
	return Object.entries(pluginPackage(id)).map(([path, content]) => [path, formatted(path, packageFileText(content))]);
}

function write(id: PackagedDistributionId, into: string) {
	for (const [path, text] of files(id)) {
		const target = join(into, path);
		mkdirSync(dirname(target), { recursive: true });
		writeFileSync(target, text);
	}
}

const [mode = '--write', target] = process.argv.slice(2);

if (mode === '--check') {
	const drift: string[] = [];
	for (const id of PACKAGED_DISTRIBUTIONS) {
		for (const [path, text] of files(id)) {
			const file = join(PLUGIN_DIR, id, path);
			if (!existsSync(file) || readFileSync(file, 'utf8') !== text) drift.push(`${id}/${path}`);
		}
	}
	if (drift.length > 0) {
		console.error(
			`ChatGPT plugin packages differ from their source: ${drift.join(', ')}. Run bun run mcp:plugin:build.`,
		);
		process.exit(1);
	}
	console.log(`ChatGPT plugin packages match their source (${PACKAGED_DISTRIBUTIONS.join(', ')}).`);
} else if (mode === '--zip') {
	const id = target as PackagedDistributionId;
	if (!PACKAGED_DISTRIBUTIONS.includes(id)) {
		console.error(`Name a distribution: ${PACKAGED_DISTRIBUTIONS.join(' | ')}`);
		process.exit(1);
	}
	const stage = mkdtempSync(join(tmpdir(), `chatgpt-plugin-${id}-`));
	write(id, stage);
	cpSync(join(PLUGIN_DIR, 'assets'), join(stage, 'assets'), { recursive: true });
	const zip = join(PLUGIN_DIR, `${id}.zip`);
	rmSync(zip, { force: true });
	// -X: no extra file attributes, -D: no directory entries — the same bytes for the same input.
	execFileSync('zip', ['-r', '-X', '-D', zip, '.'], { cwd: stage, stdio: 'inherit' });
	rmSync(stage, { recursive: true, force: true });
	console.log(`wrote ${zip}`);
} else {
	for (const id of PACKAGED_DISTRIBUTIONS) write(id, join(PLUGIN_DIR, id));
	console.log(`wrote mcp/chatgpt-plugin/{${PACKAGED_DISTRIBUTIONS.join(',')}}/`);
}
