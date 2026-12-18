import { error, fail, redirect } from '@sveltejs/kit';
import { requireAdmin } from '#lib/server/http/guards.ts';
import {
	CONTRIBUTION_PRESET_CENTS,
	openStripeSandboxStore,
	readOwnedAttempt,
	resolveStripeSandbox,
	STRIPE_SANDBOX_ATTEMPT_LIMIT,
	STRIPE_SANDBOX_DASHBOARD_URL,
	type StripeSandbox,
	startContribution,
} from '#lib/server/payments/index.ts';
import {
	NEON_DATABASE_URL_PROD,
	PAYMENTS_SANDBOX_DATABASE_URL,
	PAYMENTS_SURFACE,
	STRIPE_SANDBOX_SECRET_KEY,
	STRIPE_SANDBOX_WEBHOOK_SECRET,
	VERCEL_ENV,
} from '$app/env/private';
import type { Actions, PageServerLoad } from './$types';

const ATTEMPT_ID = /^[0-9a-f-]{36}$/;

function stripeSandbox(url: URL): StripeSandbox {
	const sandbox = resolveStripeSandbox(
		{
			PAYMENTS_SURFACE,
			STRIPE_SANDBOX_SECRET_KEY,
			STRIPE_SANDBOX_WEBHOOK_SECRET,
			PAYMENTS_SANDBOX_DATABASE_URL,
			NEON_DATABASE_URL_PROD,
			VERCEL_ENV,
		},
		url.host,
	);
	if (!sandbox.enabled && sandbox.reason === 'production') error(404, 'Not Found');
	return sandbox;
}

export const load: PageServerLoad = async ({ locals, url }) => {
	const { user } = requireAdmin(locals, url.pathname + url.search);
	const sandbox = stripeSandbox(url);
	const base = {
		title: 'Payments sandbox',
		presetCents: CONTRIBUTION_PRESET_CENTS,
		dashboardUrl: STRIPE_SANDBOX_DASHBOARD_URL,
		requestKey: crypto.randomUUID(),
	};
	if (!sandbox.enabled) return { ...base, sandbox: { enabled: false as const, reason: sandbox.reason }, attempt: null };

	const attemptId = url.searchParams.get('attempt');
	let attempt = null;
	if (attemptId && ATTEMPT_ID.test(attemptId)) {
		const store = await openStripeSandboxStore(sandbox.databaseUrl);
		const owned = await readOwnedAttempt(store, user.id, attemptId);
		if (owned) {
			attempt = {
				id: owned.id,
				cents: owned.amount.cents,
				status: owned.status,
				credited: (await store.findCredit(owned.id)) !== null,
				sessionId: owned.providerSessionId,
			};
		}
	}
	return { ...base, sandbox: { enabled: true as const }, attempt };
};

export const actions: Actions = {
	start: async ({ locals, request, url }) => {
		const { user } = requireAdmin(locals);
		if (request.headers.get('origin') !== url.origin) error(403, 'Cross-site form submissions are forbidden');
		const sandbox = stripeSandbox(url);
		if (!sandbox.enabled) return fail(409, { refusal: sandbox.reason });

		const form = await request.formData();
		const requestKey = form.get('requestKey');
		const store = await openStripeSandboxStore(sandbox.databaseUrl);
		const { createStripeSandboxProvider } = await import('#lib/server/payments/stripe.adapter.ts');
		const provider = createStripeSandboxProvider({
			secretKey: sandbox.secretKey,
			returnUrl: (attemptId) => `${url.origin}/admin/payments?attempt=${attemptId}`,
		});
		const started = await startContribution(
			{ store, provider, attemptLimit: STRIPE_SANDBOX_ATTEMPT_LIMIT },
			{
				ownerId: user.id,
				cents: form.get('cents'),
				requestKey: typeof requestKey === 'string' ? requestKey : null,
			},
		);
		if (started.kind !== 'redirect')
			return fail(started.kind === 'attempt_limit_reached' ? 429 : 400, { refusal: started.kind });
		redirect(303, started.checkoutUrl);
	},
};
