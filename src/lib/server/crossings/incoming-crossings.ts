import type { CrossingContract } from './crossing-contract.ts';
import { SITE_KEY_EXCHANGE } from './provider-key-exchange.ts';

export const INCOMING_CROSSINGS: readonly CrossingContract[] = [
	{
		id: 'telegram-webhook',
		label: 'Messages from the Telegram bot',
		kind: 'incoming-call',
		from: 'The Telegram service',
		to: 'The v10r application',
		carries: 'The start message that links a chat to an account',
		answers: {
			remove: { standing: 'decided', answer: 'It is the only way for a person to link a chat.' },
			identify: {
				standing: 'enforced',
				answer: 'Each call carries a fixed secret that is compared in constant time.',
				enforcedBy: [
					'src/routes/api/webhooks/telegram/+server.ts',
					'src/lib/server/security/secret-compare.ts#secretsEqual',
				],
			},
			limit: { standing: 'decided', answer: 'A call can only finish a link that a signed-in person started.' },
			protect: {
				standing: 'weak',
				answer: 'The call reaches the site over its encrypted address.',
				gap: 'The secret is the same in every call and does not cover the message. Whoever learns it can invent messages.',
				enforcedBy: ['src/routes/api/webhooks/telegram/+server.ts'],
			},
			contain: {
				standing: 'decided',
				answer: 'An invented message still needs the link code that the person received on the site.',
			},
			replace: {
				standing: 'weak',
				answer: 'A new secret is registered with the service and set in the application.',
				gap: 'Calls in between are refused, because only one secret works at a time.',
				enforcedBy: [],
			},
			prove: {
				standing: 'enforced',
				answer: 'Tests send a call with and without the secret.',
				enforcedBy: [
					'src/routes/api/webhooks/telegram/telegram-webhook.test.ts',
					'src/lib/server/security/secret-compare.test.ts',
				],
			},
		},
		keyExchange: SITE_KEY_EXCHANGE,
		code: {
			opens: [],
			accepts: ['src/routes/api/webhooks/telegram/+server.ts'],
			serves: [],
			browserHosts: [],
		},
	},
	{
		id: 'payment-webhook',
		label: 'Payment events',
		kind: 'incoming-call',
		from: 'The payment provider',
		to: 'The payment test of the v10r application',
		carries: 'The outcome of test payments',
		answers: {
			remove: {
				standing: 'enforced',
				answer: 'The endpoint answers as missing unless the payment test is set up.',
				enforcedBy: ['src/lib/server/payments/stripe-sandbox.ts#resolveStripeSandbox'],
			},
			identify: {
				standing: 'enforced',
				answer: 'The provider signs each message with a shared key.',
				enforcedBy: ['src/lib/server/payments/stripe.adapter.ts#readStripeSandboxDelivery'],
			},
			limit: {
				standing: 'enforced',
				answer: 'Only test events of one kind of payment are read. Live events are refused.',
				enforcedBy: ['src/lib/server/payments/stripe.adapter.ts#providerEventOf'],
			},
			protect: {
				standing: 'enforced',
				answer: 'The signature covers the whole message and its time. A message older than five minutes is refused.',
				enforcedBy: ['src/lib/server/payments/stripe.adapter.ts#readStripeSandboxDelivery'],
			},
			contain: {
				standing: 'enforced',
				answer: 'An event can move a payment only along allowed steps, and a repeated event changes nothing.',
				enforcedBy: ['src/lib/server/payments/attempt-lifecycle.ts'],
			},
			replace: {
				standing: 'decided',
				answer: 'The provider issues a new signing key. Missed events are sent again for some days.',
			},
			prove: {
				standing: 'enforced',
				answer: 'Tests send missing, forged, old and changed messages.',
				enforcedBy: [
					'src/lib/server/payments/stripe.adapter.test.ts',
					'src/routes/api/webhooks/stripe/refusal.test.ts',
					'src/lib/server/payments/attempt-lifecycle.exhaustive.test.ts',
				],
			},
		},
		keyExchange: SITE_KEY_EXCHANGE,
		code: {
			opens: [],
			accepts: [
				'src/lib/server/payments/stripe.adapter.ts#readStripeSandboxDelivery',
				'src/routes/api/webhooks/stripe/+server.ts',
			],
			serves: [],
			browserHosts: [],
		},
	},
	{
		id: 'scheduled-jobs',
		label: 'Scheduled jobs',
		kind: 'incoming-call',
		from: 'The scheduler of the hosting provider',
		to: 'The v10r application',
		carries: 'The order to run a maintenance job. No data travels in it',
		answers: {
			remove: {
				standing: 'decided',
				answer: 'Functions on request have no clock of their own, so a call from outside starts the jobs.',
			},
			identify: {
				standing: 'enforced',
				answer: 'Each call carries a fixed secret that is compared in constant time.',
				enforcedBy: ['src/lib/server/http/cron-guard.ts#guardCronRequest'],
			},
			limit: {
				standing: 'enforced',
				answer: 'A call can only name a job from a fixed list, and calls are counted.',
				enforcedBy: ['src/lib/server/jobs/index.ts#jobs', 'src/lib/server/http/cron-guard.ts#guardCronRequest'],
			},
			protect: {
				standing: 'weak',
				answer: 'The call reaches the site over its encrypted address.',
				gap: 'The same secret can be sent again until it is replaced.',
				enforcedBy: ['src/lib/server/http/cron-guard.ts#guardCronRequest'],
			},
			contain: {
				standing: 'enforced',
				answer: 'A stolen secret can only start a job early. Two runs of one job do not overlap.',
				enforcedBy: ['src/lib/server/jobs/runner.ts#runJob'],
			},
			replace: {
				standing: 'weak',
				answer: 'A new secret takes effect with the next release, for the scheduler and the application together.',
				gap: 'Only one secret works at a time.',
				enforcedBy: [],
			},
			prove: {
				standing: 'enforced',
				answer: 'Tests call with a wrong, a missing and the right secret, and start jobs twice.',
				enforcedBy: ['src/lib/server/http/cron-guard.test.ts', 'src/lib/server/jobs/overlapping-sweeps.pglite.test.ts'],
			},
		},
		keyExchange: SITE_KEY_EXCHANGE,
		code: {
			opens: [],
			accepts: [
				'src/lib/server/http/cron-guard.ts#guardCronRequest',
				'src/routes/api/cron/[job]/+server.ts',
				'src/routes/api/cron/due/+server.ts',
			],
			serves: [],
			browserHosts: [],
		},
	},
];
