import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

export const project = resolve(process.argv[2] ?? '.');

export function expect(condition, message) {
	if (!condition) throw new Error(message);
}

export function same(actual, wanted, message) {
	const [one, other] = [JSON.stringify(actual), JSON.stringify(wanted)];
	if (one !== other) throw new Error(`${message}: got ${one}, wanted ${other}`);
}

export async function rejection(promise, message) {
	const outcome = await promise.then(
		(value) => ({ value }),
		(error) => ({ error }),
	);
	if (!('error' in outcome)) throw new Error(`${message}: resolved with ${JSON.stringify(outcome.value)}`);
	expect(outcome.error instanceof Error, `${message}: rejected with something that is no Error`);
	return outcome.error;
}

export function within(promise, ms, message) {
	const { promise: late, reject } = Promise.withResolvers();
	const timer = setTimeout(() => reject(new Error(`${message}: nothing after ${ms} ms`)), ms);
	return Promise.race([promise, late]).finally(() => clearTimeout(timer));
}

export async function runChecks(title, define) {
	const checks = [];
	define({
		success: (name, run) => checks.push({ kind: 'success', name, run }),
		failure: (name, run) => checks.push({ kind: 'failure', name, run }),
	});
	const module = await import(pathToFileURL(join(project, 'dist/index.js')).href).catch((error) => ({ error }));
	const results = [];
	for (const { kind, name, run } of checks) {
		try {
			if (module.error) throw new Error(`dist/index.js does not load: ${module.error.message}`);
			await within(run(module), 40_000, name);
			results.push({ kind, name, passed: true });
		} catch (error) {
			const reason = String(error?.message ?? error)
				.split('\n')[0]
				.slice(0, 240);
			results.push({ kind, name, passed: false, reason });
		}
	}
	const passed = results.filter((result) => result.passed).length;
	console.log(JSON.stringify({ title, passed, total: results.length, results }, null, '\t'));
	process.exit(passed === results.length ? 0 : 1);
}
