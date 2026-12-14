import type { Cookies } from '@sveltejs/kit';
import { error, redirect } from '@sveltejs/kit';
import { render } from 'svelte/server';
import {
	CONTRIBUTION_MAX_CENTS,
	CONTRIBUTION_MIN_CENTS,
	CONTRIBUTION_PRESET_CENTS,
	createSimulatorProvider,
	createSqlPaymentStore,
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
	settleSimulatedCheckout,
	startContribution,
} from '#lib/server/payments/index.ts';
import { PAYMENTS_SURFACE, VERCEL, VERCEL_ENV } from '$app/env/private';
import ContributionSimulator, { type SimulatorView } from './_components/ContributionSimulator.svelte';
import type { RequestHandler } from './$types';

const SIMULATOR_PATH = '/payments-simulator';
const ATTEMPTS_COOKIE = 'payments_simulator_attempts';
const REMEMBERED_ATTEMPTS = 5;
const ATTEMPT_ALLOWANCE = 200;
const CONTENT_SECURITY_POLICY =
	"default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'";

let simulatorStore: Promise<PaymentStore> | null = null;
let attemptsStarted = 0;

function openSimulatorStore(): Promise<PaymentStore> {
	if (!resolvePaymentsSurface({ PAYMENTS_SURFACE, VERCEL, VERCEL_ENV }).open) error(404, 'Not Found');
	if (import.meta.env.DEV) {
		simulatorStore ??= import('@electric-sql/pglite').then(async ({ PGlite }) => {
			const client = new PGlite();
			await preparePaymentStore(client);
			return createSqlPaymentStore(client);
		});
		return simulatorStore;
	}
	error(404, 'Not Found');
}

function rememberedAttempts(cookies: Cookies): string[] {
	return (cookies.get(ATTEMPTS_COOKIE) ?? '').split('.').filter(Boolean).slice(0, REMEMBERED_ATTEMPTS);
}

function remember(cookies: Cookies, attemptId: string) {
	const ids = [attemptId, ...rememberedAttempts(cookies).filter((id) => id !== attemptId)];
	cookies.set(ATTEMPTS_COOKIE, ids.slice(0, REMEMBERED_ATTEMPTS).join('.'), {
		path: SIMULATOR_PATH,
		httpOnly: true,
		sameSite: 'strict',
	});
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

async function checkoutOf(store: PaymentStore, session: string | undefined): Promise<PaymentAttempt> {
	const attempt = session ? await findSimulatedCheckout(store, session) : null;
	if (!attempt) error(404, 'Not Found');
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

async function startView(store: PaymentStore, cookies: Cookies, refusal?: string): Promise<SimulatorView> {
	const attempts = await Promise.all(rememberedAttempts(cookies).map((id) => readAttempt(store, id)));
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

async function start(store: PaymentStore, form: FormData, cookies: Cookies): Promise<Response> {
	const cents = form.get('cents');
	const amount = parseContributionAmount(typeof cents === 'string' ? cents.trim() : cents);
	if (!amount.ok) return page(await startView(store, cookies, amount.refusal), 400);
	if (attemptsStarted >= ATTEMPT_ALLOWANCE) return page(await startView(store, cookies, 'allowance_spent'), 429);
	attemptsStarted += 1;

	const requestKey = form.get('requestKey');
	const started = await startContribution(
		{ store, provider: createSimulatorProvider(SIMULATOR_PATH) },
		{ cents: amount.amount.cents, requestKey: typeof requestKey === 'string' ? requestKey : null },
	);
	if (started.kind !== 'redirect') return page(await startView(store, cookies, started.kind), 409);

	for (const id of rememberedAttempts(cookies)) {
		if (id !== started.attemptId) await expireSimulatedCheckout(store, id);
	}
	remember(cookies, started.attemptId);
	redirect(303, started.checkoutUrl);
}

async function settle(store: PaymentStore, attempt: PaymentAttempt, intent: FormDataEntryValue | null) {
	if (intent === 'pay' || intent === 'decline' || intent === 'cancel') {
		return settleSimulatedCheckout(store, attempt, intent);
	}
	if (intent === 'redeliver') return redeliverSimulatedEvent(store, attempt);
	error(400, 'Unknown intent');
}

export const GET: RequestHandler = async ({ params, cookies }) => {
	const store = await openSimulatorStore();
	if (!params.session) return page(await startView(store, cookies));
	const attempt = await checkoutOf(store, params.session);
	return page({ kind: 'checkout', checkout: await attemptView(store, attempt) });
};

export const POST: RequestHandler = async ({ params, cookies, request, url }) => {
	const store = await openSimulatorStore();
	if (request.headers.get('origin') !== url.origin) error(403, 'Cross-site form submissions are forbidden');
	const form = await request.formData();
	if (!params.session) return start(store, form, cookies);
	const attempt = await checkoutOf(store, params.session);
	const result = resultView(await settle(store, attempt, form.get('intent')));
	const current = await checkoutOf(store, params.session);
	return page({ kind: 'checkout', checkout: await attemptView(store, current), result });
};
