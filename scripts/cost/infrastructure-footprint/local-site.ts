import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { BROWSER_CLIENT, buildOutputSite, type OutboundCall, type SiteAnswer } from '../crawl-regression.ts';
import { type ConfigurationName, configurationNamed, type Service } from './configurations.ts';
import { startPostgres } from './local-postgres.ts';
import { answerRedis } from './redis-process.ts';
import type { Visitor } from './visitor-requests.ts';

const DEFERRED_WORK_MS = 25;

/** One configuration in this process. A service in `outages` is configured and does not answer. */
export async function openSite(name: ConfigurationName, workDirectory: string) {
	const { functions, services } = configurationNamed(name);
	const outages = new Set<Service>();
	const answers = (service: Service) => services.includes(service) && !outages.has(service);
	const postgres = services.includes('postgres')
		? await startPostgres(
				join(workDirectory, 'database.tar'),
				readFileSync(join(workDirectory, 'search-path.txt'), 'utf-8'),
			)
		: null;
	const mails: string[] = [];
	const unanswered: Record<string, number> = {};
	globalThis.WebSocket = function openSocket(url: string) {
		if (!postgres || !answers('postgres')) throw new Error(`footprint: nothing answers the socket ${url}`);
		return postgres.connect();
	} as unknown as typeof WebSocket;
	const site = buildOutputSite(resolve('.vercel/output'), undefined, async (call, request) => {
		if (call.service === 'database' && postgres && answers('postgres')) return postgres.answer(request);
		if (call.service === 'redis' && answers('redis')) return answerRedis(join(workDirectory, 'redis.sock'), request);
		if (call.host === 'api.resend.com' && answers('mail')) {
			mails.push(((await request.json()) as { html: string }).html);
			return Response.json({ id: 'local' });
		}
		unanswered[call.host] = (unanswered[call.host] ?? 0) + 1;
		throw new TypeError('fetch failed');
	});
	return { site, functions, mails, unanswered, outages, overSockets: postgres?.overSockets };
}

export type LocalSite = Awaited<ReturnType<typeof openSite>>;

/** A visitor of `local`, and every answer they got since the last `forget`. */
export function visitorOf({ site, functions, mails }: LocalSite) {
	let received: SiteAnswer[] = [];
	const visitor: Visitor = {
		async ask(address, client = BROWSER_CLIENT, request) {
			const routed = await site.answer(address, client, functions, request);
			const answer = routed.answeredBy === 'function' && !functions ? { ...routed, status: 404 } : routed;
			if (answer.answeredBy === 'function') await new Promise((done) => setTimeout(done, DEFERRED_WORK_MS));
			received.push(answer);
			return answer;
		},
		lastMail: () => mails.at(-1),
	};
	return {
		visitor,
		received: () => received,
		forget() {
			received = [];
		},
	};
}

export const tally = (calls: readonly OutboundCall[]) => {
	const counts: Partial<Record<OutboundCall['service'], number>> = {};
	for (const { service } of calls) counts[service] = (counts[service] ?? 0) + 1;
	return counts;
};
