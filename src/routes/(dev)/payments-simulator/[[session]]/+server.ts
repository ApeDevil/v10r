import { readFile } from 'node:fs/promises';
import type { Cookies, RequestEvent } from '@sveltejs/kit';
import { error, redirect } from '@sveltejs/kit';
import { render } from 'svelte/server';
import { getClientIp } from '#lib/server/http/client-ip.ts';
import {
	arrivedOnSimulatorListener,
	CONTRIBUTION_MAX_CENTS,
	CONTRIBUTION_MIN_CENTS,
	CONTRIBUTION_PRESET_CENTS,
	createSimulatorProvider,
	createSimulatorSessions,
	createSqlPaymentStore,
	decideSimulatorAccess,
	expireSimulatedCheckout,
	findSimulatedCheckout,
	type PaymentAttempt,
	type PaymentStore,
	parseContributionAmount,
	preparePaymentStore,
	readAttempt,
	redeliverSimulatedEvent,
	resolvePaymentsSurface,
	type SimulatedCheckoutResult,
	type SimulatorSession,
	settleSimulatedCheckout,
	simulatorLocalPeers,
	startContribution,
} from '#lib/server/payments/index.ts';
import { PAYMENTS_SIMULATOR_PEERS, PAYMENTS_SURFACE, VERCEL, VERCEL_ENV } from '$app/env/private';
import ContributionSimulator, { type SimulatorView } from './_components/ContributionSimulator.svelte';
import type { RequestHandler } from './$types';

const SIMULATOR_PATH = '/payments-simulator';
const SESSION_COOKIE = 'payments_simulator_session';
const CONTENT_SECURITY_POLICY =
	"default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'";

let simulatorStore: Promise<PaymentStore> | null = null;
let localPeers: Promise<Set<string>> | null = null;
const browserSessions = createSimulatorSessions({
	sessions: 50,
	attemptsPerSession: 20,
	attemptsPerProcess: 200,
	remembered: 5,
});

function refuseNonlocal(reason: string, peerAddress: string | null): never {
	error(403, `The simulator answers only this machine (${reason}; peer ${peerAddress ?? 'unknown'})`);
}

async function guardLocalAccess(event: RequestEvent) {
	localPeers ??= readFile('/proc/net/route', 'utf8')
		.catch(() => null)
		.then((table) => simulatorLocalPeers(table, PAYMENTS_SIMULATOR_PEERS));
	const access = decideSimulatorAccess(
		{
			listener: arrivedOnSimulatorListener(event.request.headers),
			hostname: event.url.hostname,
			peerAddress: getClientIp(event),
			headers: event.request.headers,
		},
		await localPeers,
	);
	if (!access.allowed) refuseNonlocal(access.reason, access.peerAddress);
}

async function openSimulatorStore(event: RequestEvent): Promise<PaymentStore> {
	if (!resolvePaymentsSurface({ PAYMENTS_SURFACE, VERCEL, VERCEL_ENV }).open) error(404, 'Not Found');
	if (import.meta.env.DEV) {
		await guardLocalAccess(event);
		simulatorStore ??= import('@electric-sql/pglite').then(async ({ PGlite }) => {
			const client = new PGlite();
			await preparePaymentStore(client);
			return createSqlPaymentStore(client);
		});
		return simulatorStore;
	}
	error(404, 'Not Found');
}

function openBrowserSession(cookies: Cookies, url: URL): SimulatorSession {
	const opened = browserSessions.open(cookies.get(SESSION_COOKIE));
	if (opened.issued) {
		cookies.set(SESSION_COOKIE, opened.token, {
			path: SIMULATOR_PATH,
			httpOnly: true,
			sameSite: 'strict',
			secure: url.protocol === 'https:',
		});
	}
	return opened.session;
}

function verifiedBrowserSession(cookies: Cookies): SimulatorSession {
	const session = browserSessions.verify(cookies.get(SESSION_COOKIE));
	if (!session) error(403, 'No simulator session in this browser: reload the contribution form');
	return session;
}

async function attemptView(store: PaymentStore, attempt: PaymentAttempt) {
	return {
		id: attempt.id,
		cents: attempt.amount.cents,
		status: attempt.status,
		checkoutPath: attempt.checkoutUrl ?? SIMULATOR_PATH,
		credited: (await store.findCredit(attempt.id)) !== null,
	};
}

function resultView(result: SimulatedCheckoutResult) {
	if (result.kind !== 'recorded') return { kind: result.kind };
	const { recording } = result;
	return { kind: result.kind, outcome: recording.outcome };
}

async function checkoutOf(
	store: PaymentStore,
	browser: SimulatorSession,
	checkout: string | undefined,
): Promise<PaymentAttempt> {
	const attempt = checkout ? await findSimulatedCheckout(store, checkout) : null;
	if (!attempt || !browserSessions.owns(browser, attempt.id)) error(404, 'Not Found');
	return attempt;
}

function page(view: SimulatorView, status = 200): Response {
	const { head, body } = render(ContributionSimulator, { props: { view } });
	const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex, nofollow">${head}</head><body>${body}</body></html>`;
	return new Response(html, {
		status,
		headers: {
			'Content-Type': 'text/html; charset=utf-8',
			'Cache-Control': 'no-store',
			'Content-Security-Policy': CONTENT_SECURITY_POLICY,
		},
	});
}

async function startView(store: PaymentStore, browser: SimulatorSession, refusal?: string): Promise<SimulatorView> {
	const attempts = await Promise.all(browserSessions.history(browser).map((id) => readAttempt(store, id)));
	return {
		kind: 'start',
		presetCents: CONTRIBUTION_PRESET_CENTS,
		minCents: CONTRIBUTION_MIN_CENTS,
		maxCents: CONTRIBUTION_MAX_CENTS,
		requestKey: crypto.randomUUID(),
		refusal,
		attempts: await Promise.all(
			attempts.filter((attempt) => attempt !== null).map((attempt) => attemptView(store, attempt)),
		),
	};
}

async function start(store: PaymentStore, form: FormData, browser: SimulatorSession): Promise<Response> {
	const cents = form.get('cents');
	const amount = parseContributionAmount(typeof cents === 'string' ? cents.trim() : cents);
	if (!amount.ok) return page(await startView(store, browser, amount.refusal), 400);
	const requestKey = browserSessions.requestKey(browser, form.get('requestKey'));
	const admission = browserSessions.reserve(browser, requestKey);
	if (!admission.admitted) return page(await startView(store, browser, admission.reason), 429);

	let bound: string | null = null;
	let checkoutUrl: string;
	try {
		const started = await startContribution(
			{ store, provider: createSimulatorProvider(SIMULATOR_PATH) },
			{ cents: amount.amount.cents, requestKey },
		);
		if (started.kind !== 'redirect') return page(await startView(store, browser, started.kind), 409);
		bound = started.attemptId;
		checkoutUrl = started.checkoutUrl;
		for (const id of [...browser.attempts]) {
			if (id !== started.attemptId) await expireSimulatedCheckout(store, id);
		}
	} finally {
		browserSessions.settle(admission.reservation, bound);
	}
	redirect(303, checkoutUrl);
}

async function settle(store: PaymentStore, attempt: PaymentAttempt, intent: FormDataEntryValue | null) {
	if (intent === 'pay' || intent === 'decline' || intent === 'cancel') {
		return settleSimulatedCheckout(store, attempt, intent);
	}
	if (intent === 'redeliver') return redeliverSimulatedEvent(store, attempt);
	error(400, 'Unknown intent');
}

export const GET: RequestHandler = async (event) => {
	const store = await openSimulatorStore(event);
	const browser = openBrowserSession(event.cookies, event.url);
	if (!event.params.session) return page(await startView(store, browser));
	const attempt = await checkoutOf(store, browser, event.params.session);
	return page({ kind: 'checkout', checkout: await attemptView(store, attempt) });
};

export const POST: RequestHandler = async (event) => {
	const { params, request, url } = event;
	const store = await openSimulatorStore(event);
	if (request.headers.get('origin') !== url.origin) error(403, 'Cross-site form submissions are forbidden');
	const browser = verifiedBrowserSession(event.cookies);
	const form = await request.formData();
	if (!params.session) return start(store, form, browser);
	const attempt = await checkoutOf(store, browser, params.session);
	const result = resultView(await settle(store, attempt, form.get('intent')));
	const current = await checkoutOf(store, browser, params.session);
	return page({ kind: 'checkout', checkout: await attemptView(store, current), result });
};
