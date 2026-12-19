import type { RequestEvent } from '@sveltejs/kit';
import { error, redirect } from '@sveltejs/kit';
import { render } from 'svelte/server';
import { requireAdmin } from '#lib/server/http/guards.ts';
import {
	CONTRIBUTION_PRESET_CENTS,
	isStripeSandboxAbsence,
	openStripeSandboxStore,
	type PaymentStore,
	readOwnedAttempt,
	resolveStripeSandbox,
	SandboxDatabaseRefusedError,
	STRIPE_SANDBOX_ATTEMPT_LIMIT,
	STRIPE_SANDBOX_DASHBOARD_URL,
	type StripeSandbox,
	startContribution,
} from '#lib/server/payments/index.ts';
import {
	NEON_DATABASE_URL_PROD,
	PAYMENTS_SANDBOX_DATABASE_NAME,
	PAYMENTS_SANDBOX_DATABASE_ROLE,
	PAYMENTS_SANDBOX_DATABASE_URL,
	PAYMENTS_SANDBOX_DEPLOYMENT,
	PAYMENTS_SANDBOX_NEON_ENDPOINT,
	PAYMENTS_SANDBOX_ORIGIN,
	PAYMENTS_SURFACE,
	STRIPE_SANDBOX_SECRET_KEY,
	STRIPE_SANDBOX_WEBHOOK_SECRET,
	VERCEL_ENV,
	VERCEL_PROJECT_PRODUCTION_URL,
	VERCEL_TARGET_ENV,
} from '$app/env/private';
import PaymentsSandboxPage, { type PaymentsSandboxView } from './_components/PaymentsSandboxPage.svelte';
import type { RequestHandler } from './$types';

const ATTEMPT_ID = /^[0-9a-f-]{36}$/;
const CONTENT_SECURITY_POLICY =
	"default-src 'none'; style-src 'unsafe-inline'; form-action 'self' https://checkout.stripe.com; base-uri 'none'; frame-ancestors 'none'";

function stripeSandbox(url: URL): StripeSandbox {
	const sandbox = resolveStripeSandbox(
		{
			PAYMENTS_SURFACE,
			PAYMENTS_SANDBOX_DEPLOYMENT,
			PAYMENTS_SANDBOX_ORIGIN,
			STRIPE_SANDBOX_SECRET_KEY,
			STRIPE_SANDBOX_WEBHOOK_SECRET,
			PAYMENTS_SANDBOX_DATABASE_URL,
			PAYMENTS_SANDBOX_NEON_ENDPOINT,
			PAYMENTS_SANDBOX_DATABASE_NAME,
			PAYMENTS_SANDBOX_DATABASE_ROLE,
			NEON_DATABASE_URL_PROD,
			VERCEL_ENV,
			VERCEL_TARGET_ENV,
			VERCEL_PROJECT_PRODUCTION_URL,
		},
		url.origin,
	);
	if (!sandbox.enabled && isStripeSandboxAbsence(sandbox.reason)) error(404, 'Not Found');
	return sandbox;
}

async function sandboxStore(sandbox: Extract<StripeSandbox, { enabled: true }>): Promise<PaymentStore | string> {
	try {
		return await openStripeSandboxStore(sandbox.database);
	} catch (failure) {
		if (failure instanceof SandboxDatabaseRefusedError) return `storage_${failure.reason}`;
		throw failure;
	}
}

function page(view: PaymentsSandboxView, status = 200): Response {
	const { head, body } = render(PaymentsSandboxPage, { props: { view } });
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

async function view(
	{ locals, url }: RequestEvent,
	sandbox: StripeSandbox,
	refusal: string | null = null,
): Promise<PaymentsSandboxView> {
	const { user } = requireAdmin(locals, url.pathname + url.search);
	const base = {
		presetCents: CONTRIBUTION_PRESET_CENTS,
		requestKey: crypto.randomUUID(),
		dashboardUrl: STRIPE_SANDBOX_DASHBOARD_URL,
		refusal,
	};
	if (!sandbox.enabled) return { ...base, ready: false, reason: sandbox.reason, attempt: null };
	const store = await sandboxStore(sandbox);
	if (typeof store === 'string') return { ...base, ready: false, reason: store, attempt: null };

	const attemptId = url.searchParams.get('attempt');
	if (!attemptId || !ATTEMPT_ID.test(attemptId)) return { ...base, ready: true, reason: null, attempt: null };
	const owned = await readOwnedAttempt(store, user.id, attemptId);
	const attempt = owned && {
		id: owned.id,
		cents: owned.amount.cents,
		status: owned.status,
		credited: (await store.findCredit(owned.id)) !== null,
	};
	return { ...base, ready: true, reason: null, attempt };
}

export const GET: RequestHandler = async (event) => page(await view(event, stripeSandbox(event.url)));

export const POST: RequestHandler = async (event) => {
	const { locals, request, url } = event;
	const sandbox = stripeSandbox(url);
	const { user } = requireAdmin(locals);
	if (!sandbox.enabled) return page(await view(event, sandbox, sandbox.reason), 409);
	if (request.headers.get('origin') !== sandbox.origin) error(403, 'Cross-site form submissions are forbidden');

	const store = await sandboxStore(sandbox);
	if (typeof store === 'string') return page(await view(event, sandbox, store), 409);
	const form = await request.formData();
	const requestKey = form.get('requestKey');
	const { createStripeSandboxProvider } = await import('#lib/server/payments/stripe.adapter.ts');
	const provider = createStripeSandboxProvider({
		secretKey: sandbox.secretKey,
		returnUrl: (attemptId) => `${sandbox.origin}/admin/payments?attempt=${attemptId}`,
	});
	const started = await startContribution(
		{ store, provider, attemptLimit: STRIPE_SANDBOX_ATTEMPT_LIMIT },
		{
			ownerId: user.id,
			cents: form.get('cents'),
			requestKey: typeof requestKey === 'string' ? requestKey : null,
		},
	);
	if (started.kind !== 'redirect') {
		return page(await view(event, sandbox, started.kind), started.kind === 'attempt_limit_reached' ? 429 : 400);
	}
	redirect(303, started.checkoutUrl);
};
