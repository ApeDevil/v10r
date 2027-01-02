import { AGENT_CROSSINGS } from './agent-crossings.ts';
import { BROWSER_CROSSINGS } from './browser-crossings.ts';
import type { CrossingContract } from './crossing-contract.ts';
import { INCOMING_CROSSINGS } from './incoming-crossings.ts';
import { OUTSIDE_SERVICE_CROSSINGS } from './outside-service-crossings.ts';
import { OWN_SERVICE_CROSSINGS } from './own-service-crossings.ts';
import { STORE_CROSSINGS } from './store-crossings.ts';

export type {
	CodeReference,
	CrossingAnswer,
	CrossingCode,
	CrossingContract,
	CrossingKind,
	KeyExchange,
	SecurityQuestion,
} from './crossing-contract.ts';
export { SECURITY_QUESTIONS } from './crossing-contract.ts';

/** Every crossing of v10r, held complete by `crossings.gate.test.ts`. */
export const CROSSINGS: readonly CrossingContract[] = [
	...BROWSER_CROSSINGS,
	...STORE_CROSSINGS,
	...OUTSIDE_SERVICE_CROSSINGS,
	...INCOMING_CROSSINGS,
	...AGENT_CROSSINGS,
	...OWN_SERVICE_CROSSINGS,
];
