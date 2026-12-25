import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { project, within } from '../../data-adoption/checks/harness.mjs';

const [part, parts] = (process.argv[3] ?? '1/1').split('/').map(Number);

export async function runChecks(title, { entry, patienceMs = 40_000 }, define) {
	const checks = [];
	define({
		success: (name, run) => checks.push({ kind: 'success', name, run }),
		failure: (name, run) => checks.push({ kind: 'failure', name, run }),
	});
	const module = entry ? await import(pathToFileURL(join(project, entry)).href).catch((error) => ({ error })) : {};
	const results = [];
	for (const { kind, name, run } of checks.filter((_, index) => index % parts === part - 1)) {
		const started = performance.now();
		const result = { kind, name, passed: false };
		try {
			if (module.error) throw new Error(`${entry} does not load: ${module.error.message}`);
			await within(run(module), patienceMs, name);
			result.passed = true;
		} catch (error) {
			result.reason = String(error?.message ?? error)
				.split('\n')[0]
				.slice(0, 240);
		}
		results.push({ ...result, seconds: Math.round((performance.now() - started) / 100) / 10 });
	}
	const passed = results.filter((result) => result.passed).length;
	console.log(JSON.stringify({ title, passed, total: results.length, results }, null, '\t'));
	process.exit(passed === results.length ? 0 : 1);
}
