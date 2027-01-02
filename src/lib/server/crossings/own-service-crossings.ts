import type { CrossingContract } from './crossing-contract.ts';
import { UNKNOWN_KEY_EXCHANGE } from './provider-key-exchange.ts';

export const OWN_SERVICE_CROSSINGS: readonly CrossingContract[] = [
	{
		id: 'rust-service',
		label: 'The separate Rust service',
		kind: 'own-service',
		from: 'The v10r application',
		to: 'The own service written in Rust, at another hosting provider',
		carries: 'Example orders and their evaluation. No account data',
		answers: {
			remove: { standing: 'decided', answer: 'It shows how a second service is used. The site works without it.' },
			identify: {
				standing: 'weak',
				answer:
					'The application sends a fixed secret that the service compares in constant time. The service shows a certificate.',
				gap: 'The secret names the application, not the person or the request. A token that expires can take its place, and is not switched on yet.',
				enforcedBy: ['services/runtime-lab/src/http.rs', 'services/runtime-lab/src/caller_identity.rs'],
			},
			limit: {
				standing: 'enforced',
				answer: 'The secret goes only to operations that need it. Calls are limited per visitor and for the site.',
				enforcedBy: [
					'src/lib/server/showcases/external-service/client.ts',
					'src/lib/server/showcases/external-service/config.ts#GLOBAL_RATE_LIMIT_MAX',
				],
			},
			protect: {
				standing: 'weak',
				answer: 'A remote address that is not encrypted is refused, and a redirect is not followed.',
				gap: 'The same request and secret can be sent again until the secret is replaced.',
				enforcedBy: [
					'src/lib/server/showcases/external-service/targets.ts#resolveServiceTarget',
					'src/lib/server/showcases/external-service/client.ts',
				],
			},
			contain: {
				standing: 'enforced',
				answer:
					'Only its showcase uses the service, so nothing else fails with it. Answers are checked, limited in size and ended in time.',
				enforcedBy: [
					'src/lib/server/showcases/external-service/isolation.gate.test.ts',
					'src/lib/server/showcases/external-service/config.ts#MAX_RESPONSE_BYTES',
				],
			},
			replace: {
				standing: 'enforced',
				answer: 'The service accepts the new and the previous secret during a change, so no call fails.',
				enforcedBy: ['services/runtime-lab/src/http.rs'],
			},
			prove: {
				standing: 'enforced',
				answer: 'Tests cover addresses, failing answers, outages and the separation from the rest.',
				enforcedBy: [
					'src/lib/server/showcases/external-service/targets.test.ts',
					'src/lib/server/showcases/external-service/client.test.ts',
					'src/lib/server/showcases/external-service/service-outage.test.ts',
					'src/lib/server/showcases/external-service/isolation.gate.test.ts',
				],
			},
		},
		keyExchange: UNKNOWN_KEY_EXCHANGE,
		code: {
			opens: ['src/lib/server/showcases/external-service/client.ts'],
			accepts: [],
			serves: [],
			browserHosts: [],
		},
	},
];
