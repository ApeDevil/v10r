import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const here = import.meta.dirname;
const repository = resolve(here, '../../..');
const protocol = JSON.parse(readFileSync(join(here, 'protocol.json'), 'utf8'));
const [target, app, repeats = protocol.apps[app]?.repeats, only] = process.argv.slice(2);
if (!target || !protocol.apps[app])
	throw new Error('Give an empty folder, asset-list or asset-workspace, and if wanted the repeats and one arm');
const folder = resolve(target);
if (existsSync(folder)) throw new Error(`${folder} is there already`);
if (folder.startsWith(repository)) throw new Error('The folder must lie outside the repository');

const run = (command, args, options = {}) =>
	execFileSync(command, args, {
		encoding: 'utf8',
		maxBuffer: 1 << 28,
		stdio: ['ignore', 'pipe', 'inherit'],
		...options,
	});
const filled = (text, values) => text.replace(/\{\{(\w+)\}\}/g, (_, name) => values[name]);

function shuffled(items, seed) {
	const rank = (item) => createHash('sha256').update(`${seed}/${item}`).digest('hex');
	return [...items].sort((a, b) => rank(a).localeCompare(rank(b)));
}

function exportLibrary(into) {
	const checkout = mkdtempSync(join(tmpdir(), 'library-'));
	run('git', ['-C', repository, 'worktree', 'add', '-q', '--detach', checkout, protocol.library]);
	try {
		symlinkSync(join(repository, 'node_modules'), join(checkout, 'node_modules'));
		run('bun', ['scripts/mcp/build-local-package.ts'], { cwd: checkout });
		const { version } = JSON.parse(readFileSync(join(checkout, 'mcp/local/release.json'), 'utf8'));
		mkdirSync(into, { recursive: true });
		cpSync(join(checkout, `mcp/local/dist/v10r-patterns-local-${version}/server.mjs`), join(into, 'server.mjs'));
		const { patterns } = JSON.parse(readFileSync(join(checkout, 'pattern-library/registry.json'), 'utf8'));
		const named = patterns.flatMap(({ docs, code, evidence }) =>
			[...docs, ...code, ...evidence].map(({ path }) => path),
		);
		const kept = (path) =>
			!/^(pattern-library\/(bench|review)|mcp\/local\/dist)\b|(^|\/)(AGENTS|CLAUDE)\.md$/.test(path);
		for (const path of new Set(['docs/pattern-library', ...named])) {
			const from = join(checkout, path.replace(/#.*$/, ''));
			if (path.startsWith('/') || !kept(path) || !existsSync(from)) continue;
			cpSync(from, join(into, path.replace(/#.*$/, '')), {
				recursive: true,
				filter: (source) => kept(source.slice(checkout.length + 1)),
			});
		}
	} finally {
		run('git', ['-C', repository, 'worktree', 'remove', '--force', checkout]);
	}
}

const base = join(folder, 'operator/base');
const library = join(folder, 'operator/library');
cpSync(join(here, 'starter'), base, { recursive: true });
run('npm', ['install', '--no-audit', '--no-fund'], { cwd: base });
exportLibrary(library);

const { minutes } = protocol.apps[app];
const arms = Object.keys(protocol.arms).filter((arm) => !only || arm === only);
const order = Array.from({ length: Number(repeats) }, (_, block) =>
	shuffled(arms, `${protocol.library}/${app}/${block}`).map((arm) => ({ block: block + 1, arm })),
).flat();
const runs = order.map(({ block, arm }, index) => {
	const name = `run-${String(index + 1).padStart(2, '0')}`;
	const place = join(folder, name);
	mkdirSync(place);
	cpSync(base, join(place, 'app'), { recursive: true, verbatimSymlinks: true });
	cpSync(join(here, `requirements/${app}.md`), join(place, 'REQUIREMENTS.md'));
	mkdirSync(join(place, 'kit'));
	for (const file of ['browser.mjs', 'clock.mjs', ...(arm === 'mcp' ? ['ask.mjs'] : [])])
		cpSync(join(here, 'kit', file), join(place, 'kit', file));
	writeFileSync(
		join(place, 'kit/limits.json'),
		JSON.stringify({ minutes, browser: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE }),
	);
	if (arm !== 'docs') {
		cpSync(library, join(place, 'library'), { recursive: true });
		rmSync(join(place, 'library', arm === 'cards' ? 'server.mjs' : 'docs/pattern-library'), { recursive: true });
	}
	const port = 21_000 + Object.keys(protocol.apps).indexOf(app) * 1000 + index * 10;
	const reading = protocol.arms[arm];
	writeFileSync(
		join(place, 'BRIEF.md'),
		filled(readFileSync(join(here, 'kit/brief.md'), 'utf8'), {
			folder: place,
			minutes,
			reading,
			port,
			lastPort: port + 9,
		}),
	);
	return { run: name, app, block, arm, message: filled(protocol.message, { folder: place }) };
});
const packages = run('npm', ['ls', '--all', '--parseable', '--long'], { cwd: base })
	.split('\n')
	.map((line) => line.split(':')[1])
	.filter(Boolean)
	.sort();
writeFileSync(
	join(folder, 'operator/index.json'),
	`${JSON.stringify({ app, library: protocol.library, model: protocol.model, node: process.version, packages, runs }, null, '\t')}\n`,
);
console.table(runs.map(({ run: name, block, arm }) => ({ name, block, arm })));
