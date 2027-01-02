import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { startDeadline } from '#lib/server/http/deadline.ts';
import { type OutageServer, startOutageServer } from '#lib/server/test/outage-server.fixture.ts';
import { callService, SERVICE_OPERATIONS } from './client';
import { RETRY_ATTEMPTS } from './config';
import type { ServiceTarget } from './targets';

const CALL_BUDGET_MS = 300;
const LATEST_END_MS = 1_000;
const OUTAGE_LENGTH = 5;

let service: OutageServer;
let target: ServiceTarget;

beforeEach(async () => {
	vi.spyOn(console, 'warn').mockImplementation(() => {});
	service = await startOutageServer((_request, response) => {
		response.writeHead(200, { 'content-type': 'application/json' }).end('{"status":"live"}');
	});
	target = {
		id: 'local',
		origin: service.origin,
		credential: { kind: 'static', token: 'outage-credential-0123456789abcdefgh' },
	};
});

afterEach(async () => {
	vi.restoreAllMocks();
	await service.close();
});

const check = () =>
	callService(target, SERVICE_OPERATIONS.live, undefined, { deadline: startDeadline(CALL_BUDGET_MS) });

describe('external service outage', () => {
	it.each([
		['reset', 'unreachable', RETRY_ATTEMPTS],
		['silent', 'timed_out', 1],
		['stalled-body', 'timed_out', 1],
		['overloaded', 'service_error', 1],
	] as const)('%s: every call ends as %s inside its budget, and the first call after it succeeds', async (mode, kind, sentPerCall) => {
		service.fail(mode);
		for (let call = 1; call <= OUTAGE_LENGTH; call++) {
			const answer = await check();
			expect(answer).toMatchObject({ ok: false, kind });
			expect(answer.timing.totalMs).toBeLessThan(LATEST_END_MS);
			expect(service.arrivals).toHaveLength(call * sentPerCall);
		}

		service.recover();
		expect(await check()).toMatchObject({ ok: true, data: { status: 'live' }, timing: { attempts: 1 } });
	});

	it('hides a single dropped connection behind its one retry', async () => {
		service.fail('reset');
		vi.spyOn(Math, 'random').mockImplementation(() => {
			service.recover();
			return 0;
		});
		expect(await check()).toMatchObject({ ok: true, timing: { attempts: 2 } });
	});
});
