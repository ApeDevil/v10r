import type { Duration } from '@upstash/ratelimit';
import { DAILY_TOKEN_CAP, RATE_LIMIT_MAX, RATE_LIMIT_WINDOW, SITE_DAILY_TOKEN_CAP } from '#lib/server/ai/config.ts';
import { DYNAMIC_RENDER_BUDGET } from '#lib/server/http/render-budget.ts';

/**
 * Who is asking, as the server established it. `public` is a person or a user-driven agent
 * without an account; `entitled` is the noncommercial extension point no request reaches today.
 */
export type CallerClass = 'crawler' | 'public' | 'registered' | 'entitled' | 'suspended';

export const CALLER_CLASSES: readonly CallerClass[] = ['crawler', 'public', 'registered', 'entitled', 'suspended'];

/** The operations of the RPA-01 resource census that a caller's class decides. */
export type ResourceOperation =
	| 'public-reading'
	| 'public-render'
	| 'model-inference-showcase'
	| 'assistant-conversation'
	| 'personal-render';

export const RESOURCE_OPERATIONS: readonly ResourceOperation[] = [
	'public-reading',
	'public-render',
	'model-inference-showcase',
	'assistant-conversation',
	'personal-render',
];

export type AdmissionRefusal = 'crawler' | 'account_required' | 'suspended' | 'exhausted';

/** Whose count a bound keeps: one address, one account, the whole class, one instance, or the site. */
export type BoundScope = 'address' | 'account' | 'class' | 'instance' | 'site';

/** A request count the admission seam runs itself, one limiter per prefix. */
export interface RequestBound {
	unit: 'requests';
	scope: BoundScope;
	prefix: string;
	max: number;
	window: Duration;
}

/** A bound the named mechanism enforces downstream; the table states it so the allocation reads whole. */
export interface DelegatedBound {
	unit: 'requests' | 'tokens' | 'renders';
	scope: BoundScope;
	max: number;
	window: Duration;
	enforcedBy: string;
}

export type AllowanceBound = RequestBound | DelegatedBound;

export function isSeamBound(bound: AllowanceBound): bound is RequestBound {
	return 'prefix' in bound;
}

export type Allowance =
	| { verdict: 'open' }
	| { verdict: 'bounded'; bounds: readonly AllowanceBound[] }
	| { verdict: 'refused'; reason: Exclude<AdmissionRefusal, 'exhausted'> };

const OPEN: Allowance = { verdict: 'open' };
const NO_CRAWLER: Allowance = { verdict: 'refused', reason: 'crawler' };
const ACCOUNT_REQUIRED: Allowance = { verdict: 'refused', reason: 'account_required' };
const SUSPENDED: Allowance = { verdict: 'refused', reason: 'suspended' };

const DYNAMIC_RENDERS: DelegatedBound = {
	unit: 'renders',
	scope: 'instance',
	max: DYNAMIC_RENDER_BUDGET.renders,
	window: DYNAMIC_RENDER_BUDGET.window,
	enforcedBy: 'src/lib/server/http/render-budget.hook.ts',
};

const ACCOUNT_RENDERS: DelegatedBound = { ...DYNAMIC_RENDERS, scope: 'account' };

const SHOWCASE_PER_ADDRESS: RequestBound = {
	unit: 'requests',
	scope: 'address',
	prefix: 'rl:cycle-ai',
	max: 5,
	window: '1 m',
};

const ACCOUNT_TOKENS: DelegatedBound = {
	unit: 'tokens',
	scope: 'account',
	max: DAILY_TOKEN_CAP,
	window: '1 d',
	enforcedBy: 'src/lib/server/ai/budget.ts',
};

const SITE_TOKENS: DelegatedBound = {
	unit: 'tokens',
	scope: 'site',
	max: SITE_DAILY_TOKEN_CAP,
	window: '1 d',
	enforcedBy: 'src/lib/server/ai/budget.ts',
};

const REGISTERED_SHOWCASE: Allowance = {
	verdict: 'bounded',
	bounds: [SHOWCASE_PER_ADDRESS, ACCOUNT_TOKENS, SITE_TOKENS],
};

const REGISTERED_CONVERSATION: Allowance = {
	verdict: 'bounded',
	bounds: [
		{
			unit: 'requests',
			scope: 'account',
			max: RATE_LIMIT_MAX,
			window: RATE_LIMIT_WINDOW,
			enforcedBy: 'src/lib/server/ai/guard.ts',
		},
		ACCOUNT_TOKENS,
		SITE_TOKENS,
	],
};

const RENDERED_ON_COUNT: Allowance = { verdict: 'bounded', bounds: [DYNAMIC_RENDERS] };
const RENDERED_ON_ACCOUNT: Allowance = { verdict: 'bounded', bounds: [ACCOUNT_RENDERS] };

/**
 * The allocation: operation × caller class → allowance. `entitled` repeats `registered` on
 * purpose; raising it is an owner decision. Why each row is what it is:
 * docs/blueprint/abuse/resource-entitlement.md.
 */
export const RESOURCE_ALLOWANCES: Readonly<Record<ResourceOperation, Readonly<Record<CallerClass, Allowance>>>> = {
	'public-reading': { crawler: OPEN, public: OPEN, registered: OPEN, entitled: OPEN, suspended: OPEN },
	'public-render': {
		crawler: RENDERED_ON_COUNT,
		public: RENDERED_ON_COUNT,
		registered: RENDERED_ON_ACCOUNT,
		entitled: RENDERED_ON_ACCOUNT,
		suspended: RENDERED_ON_COUNT,
	},
	'model-inference-showcase': {
		crawler: NO_CRAWLER,
		public: {
			verdict: 'bounded',
			bounds: [
				SHOWCASE_PER_ADDRESS,
				{ unit: 'requests', scope: 'class', prefix: 'rl:cycle-ai:anonymous', max: 60, window: '1 h' },
				{ ...ACCOUNT_TOKENS, scope: 'class' },
				SITE_TOKENS,
			],
		},
		registered: REGISTERED_SHOWCASE,
		entitled: REGISTERED_SHOWCASE,
		suspended: SUSPENDED,
	},
	'assistant-conversation': {
		crawler: NO_CRAWLER,
		public: ACCOUNT_REQUIRED,
		registered: REGISTERED_CONVERSATION,
		entitled: REGISTERED_CONVERSATION,
		suspended: SUSPENDED,
	},
	'personal-render': {
		crawler: ACCOUNT_REQUIRED,
		public: ACCOUNT_REQUIRED,
		registered: OPEN,
		entitled: OPEN,
		suspended: SUSPENDED,
	},
};

export function allowanceFor(operation: ResourceOperation, callerClass: CallerClass): Allowance {
	return RESOURCE_ALLOWANCES[operation][callerClass];
}
