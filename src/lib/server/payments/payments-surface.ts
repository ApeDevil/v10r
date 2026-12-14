export interface PaymentsSurfaceEnvironment {
	PAYMENTS_SURFACE?: string;
	VERCEL?: string;
	VERCEL_ENV?: string;
}

export type PaymentsSurface =
	| { open: true; provider: 'simulator' }
	| { open: false; reason: 'switched_off' | 'hosted_environment' };

const HOSTED_ENVIRONMENTS = new Set(['production', 'preview']);

export function resolvePaymentsSurface(environment: PaymentsSurfaceEnvironment): PaymentsSurface {
	const vercelEnv = environment.VERCEL_ENV?.trim().toLowerCase() ?? '';
	if (environment.VERCEL?.trim() || HOSTED_ENVIRONMENTS.has(vercelEnv)) {
		return { open: false, reason: 'hosted_environment' };
	}
	if (environment.PAYMENTS_SURFACE?.trim() === 'simulator') return { open: true, provider: 'simulator' };
	return { open: false, reason: 'switched_off' };
}
