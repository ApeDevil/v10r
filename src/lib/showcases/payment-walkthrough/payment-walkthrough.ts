export const WALKTHROUGH_ACTORS = ['visitor', 'browser', 'server', 'checkout', 'database'] as const;

export type WalkthroughActor = (typeof WALKTHROUGH_ACTORS)[number];

export const WALKTHROUGH_SCENARIOS = ['success', 'decline', 'cancel', 'retry', 'duplicate'] as const;

export type WalkthroughScenarioId = (typeof WALKTHROUGH_SCENARIOS)[number];

export type SimulatedAttemptStatus = 'open' | 'paid' | 'expired';

export interface SimulatedPaymentState {
	attempts: { id: string; status: SimulatedAttemptStatus }[];
	events: number;
	credits: number;
}

export interface WalkthroughCheck {
	simulated: string;
	real: string;
}

export interface WalkthroughStep {
	from: WalkthroughActor;
	to: WalkthroughActor;
	label: string;
	detail: string;
	learns: string;
	check?: WalkthroughCheck;
	state: SimulatedPaymentState;
	changed: boolean;
}

export interface WalkthroughScenario {
	id: WalkthroughScenarioId;
	label: string;
	summary: string;
	steps: WalkthroughStep[];
}

export type WalkthroughCopyKey =
	| 'banner_title'
	| 'banner_body'
	| 'lede'
	| 'scenario_legend'
	| 'step_of'
	| 'previous'
	| 'next'
	| 'play'
	| 'pause'
	| 'replay'
	| 'reset'
	| 'sequence_heading'
	| 'step_heading'
	| 'knows_heading'
	| 'knows_nothing'
	| 'state_heading'
	| 'state_no_attempt'
	| 'state_attempt'
	| 'state_events'
	| 'state_credits'
	| 'state_changed'
	| 'status_open'
	| 'status_paid'
	| 'status_expired'
	| 'check_simulated'
	| 'check_real'
	| 'limits_heading';

export interface PaymentWalkthroughProps {
	copy: Record<WalkthroughCopyKey, string>;
	actors: { id: WalkthroughActor; name: string; role: string }[];
	scenarios: WalkthroughScenario[];
	limits: string[];
}
