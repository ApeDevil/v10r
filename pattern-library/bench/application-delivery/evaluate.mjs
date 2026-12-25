import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const lastLines = (text) => text.trim().split('\n').slice(-8).join('\n').slice(-800);

export async function evaluateApplication(folder, app, options = {}) {
	const { evaluate, checks } = await import(`./evaluator/${app}.mjs`);
	const copy = mkdtempSync(join(tmpdir(), 'evaluated-'));
	try {
		cpSync(resolve(folder), copy, {
			recursive: true,
			verbatimSymlinks: true,
			filter: (source) => !/\/\.next$/.test(source.slice(resolve(folder).length)),
		});
		const { scripts } = JSON.parse(readFileSync(join(copy, 'package.json'), 'utf8'));
		const env = { ...process.env, NEXT_TELEMETRY_DISABLED: '1' };
		let typesPass = null;
		for (const script of ['check', 'build']) {
			if (!scripts?.[script]) continue;
			const { status, stdout, stderr } = spawnSync('npm', ['run', script], { cwd: copy, encoding: 'utf8', env });
			if (status !== 0 && script === 'build') return refused(app, checks, lastLines(stdout + stderr));
			if (script === 'check') typesPass = status === 0;
		}
		const rounds = [];
		for (let round = 0; round < (options.rounds ?? 1); round++)
			rounds.push(await evaluate(copy, options).catch((error) => unmet(checks, error.message)));
		return { app, built: true, typesPass, results: rounds[0], rounds };
	} finally {
		rmSync(copy, { recursive: true, force: true });
	}
}

function refused(app, checks, reason) {
	const results = unmet(checks, 'It does not build');
	return { app, built: false, typesPass: null, reason, results, rounds: [results] };
}

const unmet = (checks, reason) =>
	checks.map(({ id, kind, group, says }) => ({ id, kind, group, says, passed: false, reason }));

if (process.argv[1] === fileURLToPath(import.meta.url)) {
	const [folder, app, only] = process.argv.slice(2);
	if (!existsSync(folder ?? ''))
		throw new Error('Give the folder of an application, its name, and if wanted check ids');
	const outcome = await evaluateApplication(folder, app, { only: only?.split(',') });
	console.log(JSON.stringify(outcome, null, '\t'));
	process.exitCode = outcome.results.every(({ passed }) => passed) ? 0 : 1;
}
