const mean = (values) => values.reduce((sum, value) => sum + value, 0) / values.length;

function* selections(values, size, from = 0) {
	if (size === 0) {
		yield [];
		return;
	}
	for (let index = from; index <= values.length - size; index++)
		for (const rest of selections(values, size - 1, index + 1)) yield [index, ...rest];
}

function everyDifference({ one, other }) {
	const all = [...one, ...other];
	const total = all.reduce((sum, value) => sum + value, 0);
	return [...selections(all, one.length)].map((picked) => {
		const sum = picked.reduce((subtotal, index) => subtotal + all[index], 0);
		return sum / one.length - (total - sum) / other.length;
	});
}

function tally(entries) {
	const ways = new Map();
	for (const [value, times] of entries) {
		const rounded = Number(value.toPrecision(12));
		ways.set(rounded, (ways.get(rounded) ?? 0) + times);
	}
	return ways;
}

export function comparePerApp(strata) {
	const observed = mean(strata.map(({ one, other }) => mean(one) - mean(other)));
	const reached = Math.abs(observed) * (1 - 1e-9);
	let combined = new Map([[0, 1]]);
	for (const stratum of strata) {
		const own = tally(everyDifference(stratum).map((difference) => [difference / strata.length, 1]));
		combined = tally(
			[...combined].flatMap(([sum, ways]) => [...own].map(([part, times]) => [sum + part, ways * times])),
		);
	}
	const all = [...combined.values()].reduce((sum, ways) => sum + ways, 0);
	const asFar = [...combined].reduce((sum, [value, ways]) => sum + (Math.abs(value) >= reached ? ways : 0), 0);
	return { difference: observed, p: asFar / all };
}

export function holm(tests) {
	const sorted = [...tests].sort((a, b) => a.p - b.p);
	let highest = 0;
	return sorted.map((test, index) => {
		highest = Math.min(1, Math.max(highest, test.p * (sorted.length - index)));
		return { ...test, adjusted: highest };
	});
}

export function summarize(runs) {
	const counted = runs.filter((run) => !run.void && !run.missing);
	const apps = [...new Set(counted.map(({ app }) => app))];
	const values = (app, arm, read) => counted.filter((run) => run.app === app && run.arm === arm).map(read);
	const compared = (one, other, read) => {
		const strata = apps.map((app) => ({ one: values(app, one, read), other: values(app, other, read) }));
		return strata.every((stratum) => stratum.one.length > 0 && stratum.other.length > 0) ? comparePerApp(strata) : null;
	};
	const primary = holm(
		['cards', 'mcp'].flatMap((arm) =>
			['share', 'processedContext'].flatMap((outcome) => {
				const result = compared(arm, 'docs', (run) => run[outcome]);
				return result ? [{ arm, outcome, ...result }] : [];
			}),
		),
	);
	const secondary = Object.fromEntries(
		['share', 'correct', 'seconds', 'processedContext', 'finalContext', 'outputTokens'].map((name) => [
			name,
			Object.fromEntries(
				[
					['cards', 'docs'],
					['mcp', 'docs'],
					['cards', 'mcp'],
				].map(([one, other]) => [`${one} against ${other}`, compared(one, other, (run) => Number(run[name]))]),
			),
		]),
	);
	return {
		counted: counted.length,
		void: runs.filter((run) => run.void).length,
		verdicts: verdicts(primary),
		primary,
		secondary,
	};
}

function verdicts(primary) {
	const shown = (arm, outcome) => {
		const { adjusted, difference } = primary.find((test) => test.arm === arm && test.outcome === outcome);
		return adjusted < 0.05 ? Math.sign(difference) : 0;
	};
	return Object.fromEntries(
		[...new Set(primary.map(({ arm }) => arm))].map((arm) => {
			const [share, context] = [shown(arm, 'share'), shown(arm, 'processedContext')];
			if (share > 0) return [arm, context > 0 ? 'more correct, at a higher price' : 'better'];
			if (share < 0) return [arm, 'worse'];
			return [
				arm,
				['cheaper, no difference in correctness shown', 'nothing shown', 'ordinary development wins'][context + 1],
			];
		}),
	);
}
