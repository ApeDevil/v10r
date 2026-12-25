import { comparePerApp, holm } from '../application-delivery/statistics.mjs';

export const PRIMARY = ['changeShare', 'regressions', 'processedContext'];
const SECONDARY = ['complete', 'seconds', 'finalContext', 'outputTokens', 'linesChanged', 'filesChanged'];
const PAIRS = [
	['cards', 'docs'],
	['mcp', 'docs'],
	['cards', 'mcp'],
];

export function readOutcome(original, changed, late = false) {
	const before = new Map(original.map(({ id, passed }) => [id, passed]));
	const added = changed.filter((check) => check.added);
	const kept = changed.filter((check) => !check.added);
	const missed = added.filter(({ passed }) => !passed);
	const broken = kept.filter(({ id, passed }) => before.get(id) && !passed);
	return {
		changeShare: late ? 0 : (added.length - missed.length) / added.length,
		regressions: broken.length,
		complete: !late && broken.length === 0 && missed.every(({ kind }) => kind !== 'stated'),
		missed: missed.map(({ id, kind, reason }) => ({ id, kind, reason })),
		broken: broken.map(({ id, kind, reason }) => ({ id, kind, reason })),
		repaired: kept.filter(({ id, passed }) => !before.get(id) && passed).map(({ id }) => id),
		unstable: changed.filter(({ stable }) => !stable).map(({ id }) => id),
	};
}

export function compareArms(runs, names = PRIMARY) {
	const counted = runs.filter((run) => !run.void);
	const apps = [...new Set(counted.map(({ app }) => app))];
	const values = (app, arm, name) =>
		counted.filter((run) => run.app === app && run.arm === arm).map((run) => Number(run[name]));
	const compared = ([one, other], name) =>
		comparePerApp(apps.map((app) => ({ one: values(app, one, name), other: values(app, other, name) })));
	const against = PAIRS.filter(([, other]) => other === 'docs');
	return {
		counted: counted.length,
		primary: holm(
			against.flatMap(([arm, other]) => names.map((name) => ({ arm, outcome: name, ...compared([arm, other], name) }))),
		),
		secondary: SECONDARY.flatMap((name) =>
			PAIRS.map(([one, other]) => ({ one, other, outcome: name, ...compared([one, other], name) })),
		),
	};
}
