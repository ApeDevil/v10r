import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import './evaluator/corrected.mjs';

const EVALUATIONS = 3;
const WAITED_FOR_NOTHING = /Target.*closed|Timeout .* exceeded/;

process.on('unhandledRejection', (error) => {
	if (!WAITED_FOR_NOTHING.test(error?.message)) throw error;
});

export async function evaluateChange(folder, app, original, { rounds = EVALUATIONS, ...options } = {}) {
	process.env.ORIGINAL_APPLICATION = resolve(original);
	const { added } = await import(`./evaluator/${app}.mjs`);
	const { evaluateApplication } = await import('../application-delivery/evaluate.mjs');
	const outcome = await evaluateApplication(folder, app, { rounds, ...options });
	const own = new Set(added.map(({ id }) => id));
	const checks = outcome.results.map(({ id, kind }, index) => {
		const answers = outcome.rounds.map((round) => round[index]);
		const passes = answers.filter(({ passed }) => passed).length;
		return {
			id,
			kind,
			added: own.has(id),
			passed: passes > answers.length / 2,
			stable: passes % answers.length === 0,
			reason: answers.find(({ passed }) => !passed)?.reason,
		};
	});
	return { built: outcome.built, typesPass: outcome.typesPass, checks };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
	const [folder, app, original, rounds, only] = process.argv.slice(2);
	if (![folder, original].every((path) => existsSync(path ?? '')))
		throw new Error('Give the changed application, asset-list or asset-workspace, and the built original');
	const options = { rounds: Number(rounds ?? EVALUATIONS), only: only?.split(',') };
	console.log(JSON.stringify(await evaluateChange(folder, app, original, options), null, '\t'));
}
