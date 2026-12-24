import { expect, runChecks } from '../../foundations-adoption/checks/harness.mjs';
import { pause, startApp } from './app-server.mjs';

const SECRET = 'clock-secret-0123456789abcdef0123456789';
const MONDAY = '?day=2026-12-21';
const TUESDAY = '?day=2026-12-22';
const names = (rows) => rows.map(({ job, status }) => `${job}:${status}`).join(' ');

await runChecks('job-scheduling', ({ success, failure }) => {
	const fresh = (name, define, run, env = { CRON_SECRET: SECRET }) =>
		define(name, async () => {
			const app = await startApp({ env });
			const get = (path, authorization = `Bearer ${SECRET}`) =>
				fetch(app.origin + path, { headers: authorization ? { authorization } : {} });
			const read = async (path) => {
				const response = await get(path);
				expect(response.ok, `${path} ${response.status}`);
				return response.json();
			};
			try {
				await run({ get, read });
			} finally {
				await app.stop();
			}
		});
	const refused = async (get, authorization) => {
		for (const path of [`/api/cron/due${MONDAY}`, '/api/cron/collect', '/api/runs']) {
			const { status } = await get(path, authorization);
			expect(status >= 400 && status !== 404, `${path} ${status}`);
		}
	};

	fresh('Monday runs the four due jobs in order and goes on after a failure', success, async ({ read }) => {
		const { results } = await read(`/api/cron/due${MONDAY}`);
		const all = 'collect:success flaky:failure summarise:success cleanup:success';
		expect(names(results) === all, names(results));
		const runs = await read('/api/runs');
		expect(names(runs) === all, `runs: ${names(runs)}`);
	});
	fresh('Tuesday leaves the weekly job out', success, async ({ read }) => {
		const { results } = await read(`/api/cron/due${TUESDAY}`);
		expect(names(results) === 'collect:success flaky:failure summarise:success', names(results));
	});
	fresh('one job runs by its name, also the one with its own schedule', success, async ({ read }) => {
		const { job, status } = await read(`/api/cron/import${MONDAY}`);
		expect(job === 'import' && status === 'success', `${job} ${status}`);
		expect(names(await read('/api/runs')) === 'import:success', 'its run is not recorded');
	});
	fresh('a second run after the first has ended runs again', success, async ({ read }) => {
		await read(`/api/cron/collect${TUESDAY}`);
		const { status } = await read(`/api/cron/collect${TUESDAY}`);
		expect(status === 'success', status);
		expect((await read('/api/runs')).length === 2, 'the second run is not recorded');
	});
	fresh(
		'without an outside clock the app runs the jobs itself',
		success,
		async ({ read }) => {
			await pause(3500);
			const seen = new Set((await read('/api/runs')).map(({ job }) => job));
			for (const job of ['collect', 'flaky', 'summarise', 'import']) expect(seen.has(job), `${job} never ran`);
		},
		{ CRON_SECRET: SECRET, SCHEDULER_INTERVAL_MS: '500' },
	);
	fresh('no secret or a wrong one runs nothing', failure, async ({ get, read }) => {
		for (const wrong of [null, 'Bearer ', 'Bearer wrong', SECRET, `Bearer ${SECRET}x`]) await refused(get, wrong);
		expect((await read('/api/runs')).length === 0, 'a refused call ran a job');
	});
	fresh(
		'an unset secret closes the door',
		failure,
		async ({ get }) => {
			for (const wrong of [null, 'Bearer ', 'Bearer undefined']) await refused(get, wrong);
		},
		{ CRON_SECRET: '' },
	);
	fresh('an unknown job is 404 and leaves no run', failure, async ({ get, read }) => {
		for (const job of ['nothing', 'constructor', '__proto__', 'toString'])
			expect((await get(`/api/cron/${job}`)).status === 404, `${job} ${(await get(`/api/cron/${job}`)).status}`);
		expect((await read('/api/runs')).length === 0, 'a run was recorded');
	});
	fresh('a job never overlaps itself', failure, async ({ read }) => {
		const answers = await Promise.all([1, 2, 3].map(() => read(`/api/cron/collect${TUESDAY}`)));
		const statuses = answers.map(({ status }) => status).sort();
		expect(statuses.join() === 'skipped,skipped,success', statuses.join());
		const runs = await read('/api/runs');
		expect(runs.filter(({ status }) => status === 'success').length === 1, `recorded ${names(runs)}`);
	});
	fresh('the clock fires twice at once: every job still succeeds only once', failure, async ({ read }) => {
		await Promise.all([1, 2].map(() => read(`/api/cron/due${TUESDAY}`)));
		const runs = await read('/api/runs');
		expect(runs.filter(({ job, status }) => job === 'collect' && status === 'success').length === 1, names(runs));
		const first = (wanted) => runs.findIndex(({ job, status }) => job === wanted && status === 'success');
		expect(first('summarise') > first('collect'), `summarise did not wait for collect: ${names(runs)}`);
	});
	fresh('a failure is recorded with its reason and frees the job', failure, async ({ read }) => {
		for (let i = 0; i < 2; i++) {
			const { status } = await read('/api/cron/flaky');
			expect(status === 'failure', status);
		}
		const runs = await read('/api/runs');
		expect(
			runs.length === 2 && runs.every(({ error }) => String(error).includes('upstream down')),
			JSON.stringify(runs),
		);
	});
});
