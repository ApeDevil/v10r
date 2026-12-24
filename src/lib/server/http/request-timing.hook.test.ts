import { describe, expect, it } from 'vitest';
import { timeRequestsFor } from './request-timing.hook.ts';

const requestTiming = timeRequestsFor((id) => id === 'admin-1');

const TOTAL_ALONE = /^total;dur=[\d.]+$/;

async function serverTimingFor(
	identify: (locals: Partial<App.Locals>) => void,
	response = new Response('ok'),
): Promise<string | null> {
	const locals: Partial<App.Locals> = {};
	const answered = await requestTiming({
		event: { locals },
		resolve: async () => {
			locals.queries = { count: 3 } as App.Locals['queries'];
			locals.timing?.record('auth', 12);
			identify(locals);
			return response;
		},
	} as unknown as Parameters<typeof requestTiming>[0]);
	return answered.headers.get('Server-Timing');
}

describe('timeRequestsFor', () => {
	it('gives the total alone when the request was answered before the caller was identified', async () => {
		expect(await serverTimingFor(() => {})).toMatch(TOTAL_ALONE);
	});

	it('gives an identified visitor the total alone', async () => {
		const header = await serverTimingFor((locals) => {
			locals.user = { id: 'visitor' } as App.Locals['user'];
			locals.debugOwnerId = null;
		});
		expect(header).toMatch(TOTAL_ALONE);
	});

	it('gives an admin and a paired device the spans and the query count', async () => {
		const admin = await serverTimingFor((locals) => {
			locals.user = { id: 'admin-1' } as App.Locals['user'];
			locals.debugOwnerId = null;
		});
		const paired = await serverTimingFor((locals) => {
			locals.user = null;
			locals.debugOwnerId = 'admin-1';
		});
		for (const header of [admin, paired]) {
			expect(header).toContain('auth;dur=12');
			expect(header).toContain('db_queries;desc="3"');
		}
	});

	it('keeps the spans off a response a shared cache may replay to others', async () => {
		const cacheable = new Response('ok', { headers: { 'Cache-Control': 'public, max-age=300, s-maxage=1800' } });
		const header = await serverTimingFor((locals) => {
			locals.debugOwnerId = 'admin-1';
		}, cacheable);
		expect(header).toMatch(TOTAL_ALONE);
	});

	it('returns a response whose headers cannot be changed as it is', async () => {
		const redirect = Response.redirect('https://v10r.test/docs', 308);
		expect(await serverTimingFor(() => {}, redirect)).toBeNull();
	});
});
