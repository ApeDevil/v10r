import { normalizeIpKey } from '#lib/server/abuse/index.ts';
import { createLimiter } from '#lib/server/http/rate-limit.ts';
import {
	openStripeSandboxStore,
	recordProviderEvent,
	resolveStripeSandbox,
	SandboxDatabaseRefusedError,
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
import type { RequestHandler } from './$types';

const limiter = createLimiter('rl:webhook:stripe-sandbox', 120, '1 m');
const MAX_BODY_BYTES = 64 * 1024;

export const POST: RequestHandler = async ({ request, locals, url }) => {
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
	if (!sandbox.enabled) return new Response(null, { status: 404 });

	const { success } = await limiter.limit(normalizeIpKey(locals.clientIp) ?? 'anon');
	if (!success) return Response.json({ ok: false }, { status: 429 });

	if (Number(request.headers.get('content-length') ?? 0) > MAX_BODY_BYTES) {
		return Response.json({ ok: false }, { status: 413 });
	}
	const rawBody = await request.text();
	if (new TextEncoder().encode(rawBody).byteLength > MAX_BODY_BYTES) {
		return Response.json({ ok: false }, { status: 413 });
	}

	const { readStripeSandboxDelivery } = await import('#lib/server/payments/stripe.adapter.ts');
	const delivery = await readStripeSandboxDelivery(
		rawBody,
		request.headers.get('stripe-signature'),
		sandbox.webhookSecret,
	);
	if (delivery.kind === 'invalid_signature') return Response.json({ ok: false }, { status: 400 });
	if (delivery.kind === 'live') return Response.json({ ok: false, refused: 'live' }, { status: 400 });
	if (delivery.kind === 'ignored') return Response.json({ ok: true, ignored: delivery.type });

	let store: Awaited<ReturnType<typeof openStripeSandboxStore>>;
	try {
		store = await openStripeSandboxStore(sandbox.database);
	} catch (failure) {
		if (failure instanceof SandboxDatabaseRefusedError) return new Response(null, { status: 503 });
		throw failure;
	}
	const recording = await recordProviderEvent(store, delivery.event);
	return Response.json({ ok: true, outcome: recording.outcome });
};
