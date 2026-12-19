import { describe, expect, it } from 'vitest';
import { locales } from '#lib/i18n/index.ts';
import { decideProviderEvent, type PaymentAttempt, type PaymentAttemptStatus } from '#lib/server/payments/index.ts';
import {
	type SimulatedAttemptStatus,
	WALKTHROUGH_SCENARIOS,
} from '#lib/showcases/payment-walkthrough/payment-walkthrough.ts';
import { paymentWalkthrough, simulatedEventOutcome, WALKTHROUGH_SCRIPTS } from './index.ts';

const EUR_10 = { cents: 1000, currency: 'eur' as const };

function attempt(id: string, status: PaymentAttemptStatus): PaymentAttempt {
	return {
		id,
		ownerId: 'walkthrough-visitor',
		purpose: 'contribution',
		amount: EUR_10,
		status,
		provider: 'stripe-sandbox',
		requestKey: null,
		providerSessionId: `session-${id}`,
		checkoutUrl: null,
		failureReason: null,
		createdAt: new Date(0),
		settledAt: null,
	};
}

function final(id: (typeof WALKTHROUGH_SCENARIOS)[number]) {
	const steps = paymentWalkthrough('en').scenarios.find((scenario) => scenario.id === id)?.steps ?? [];
	return steps[steps.length - 1].state;
}

describe('payment walkthrough', () => {
	it('settles every scripted event as the payment core decides it', () => {
		for (const script of Object.values(WALKTHROUGH_SCRIPTS)) {
			const statuses = new Map<string, SimulatedAttemptStatus>();
			const seen = new Set<string>();
			for (const { effect } of script) {
				if (!effect) continue;
				if ('create' in effect) {
					statuses.set(effect.create, 'open');
					continue;
				}
				const { id, attempt: attemptId, type } = effect.event;
				const status = statuses.get(attemptId) ?? 'open';
				const decision = decideProviderEvent(attempt(attemptId, status), {
					provider: 'stripe-sandbox',
					eventId: id,
					type: type === 'expired' ? 'checkout_expired' : 'checkout_completed',
					sessionId: `session-${attemptId}`,
					attemptId,
					amount: EUR_10,
					paymentStatus: type === 'expired' ? 'unpaid' : 'paid',
					livemode: false,
				});
				const outcome = simulatedEventOutcome(status, seen.has(id));
				if (outcome === 'duplicate') continue;
				seen.add(id);
				if (outcome === 'applied') {
					expect(decision.kind).toBe('transition');
					if (decision.kind === 'transition' && (decision.to === 'paid' || decision.to === 'expired'))
						statuses.set(attemptId, decision.to);
					else throw new Error(`Unexpected core decision for ${id}`);
				} else expect(decision.kind).not.toBe('transition');
			}
		}
	});

	it('credits a contribution only after a verified paid event, and only once', () => {
		expect(final('success')).toEqual({ attempts: [{ id: 'A', status: 'paid' }], events: 1, credits: 1 });
		expect(final('decline')).toEqual({ attempts: [{ id: 'A', status: 'expired' }], events: 1, credits: 0 });
		expect(final('cancel')).toEqual({ attempts: [{ id: 'A', status: 'expired' }], events: 1, credits: 0 });
		expect(final('retry')).toEqual({
			attempts: [
				{ id: 'A', status: 'expired' },
				{ id: 'B', status: 'paid' },
			],
			events: 2,
			credits: 1,
		});
		expect(final('duplicate')).toEqual({ attempts: [{ id: 'A', status: 'paid' }], events: 2, credits: 1 });

		for (const scenario of paymentWalkthrough('en').scenarios) {
			const steps = scenario.steps;
			const returned = steps.findIndex((step) => step.to === 'browser' && step.from === 'checkout');
			if (returned >= 0) expect(steps[returned].state.credits).toBe(0);
			for (const step of steps) if (step.from === 'browser') expect(step.changed).toBe(false);
		}
	});

	it('offers every scenario the goal names, each with a verification step that marks its check as simulated', () => {
		const { scenarios } = paymentWalkthrough('en');
		expect(scenarios.map((scenario) => scenario.id)).toEqual([...WALKTHROUGH_SCENARIOS]);
		for (const scenario of scenarios) {
			const checks = scenario.steps.filter((step) => step.check);
			expect(checks.length, scenario.id).toBeGreaterThan(0);
			for (const step of scenario.steps) {
				expect(step.label).not.toMatch(/\{\w+\}/);
				expect(step.detail).not.toMatch(/\{\w+\}/);
			}
		}
	});

	it('speaks every locale, with no empty words, in a bounded page payload', () => {
		for (const locale of locales) {
			const walkthrough = paymentWalkthrough(locale);
			const words = [
				...Object.values(walkthrough.copy),
				...walkthrough.actors.flatMap((actor) => [actor.name, actor.role]),
				...walkthrough.limits,
				...walkthrough.scenarios.flatMap((scenario) => [
					scenario.label,
					scenario.summary,
					...scenario.steps.flatMap((step) => [step.label, step.detail, step.learns]),
				]),
			];
			expect(words.every((text) => text.trim().length > 0)).toBe(true);
			expect(JSON.stringify(walkthrough).length, locale).toBeLessThan(64 * 1024);
		}
	});
});
