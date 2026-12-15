import type { Locale } from '#lib/i18n/index.ts';
import * as m from '#lib/paraglide/messages.js';
import {
	type PaymentWalkthroughProps,
	type SimulatedAttemptStatus,
	type SimulatedPaymentState,
	WALKTHROUGH_ACTORS,
	type WalkthroughActor,
	type WalkthroughCopyKey,
	type WalkthroughScenarioId,
	type WalkthroughStep,
} from '#lib/showcases/payment-walkthrough/payment-walkthrough.ts';

interface StepParams {
	attempt: string;
	key: string;
	session: string;
	event: string;
}

type Message = (inputs: StepParams, options: { locale: Locale }) => string;

type SimulatedEventType = 'completed_paid' | 'expired';

export type SimulatedEffect = { create: string } | { event: { id: string; attempt: string; type: SimulatedEventType } };

interface StepKind {
	from: WalkthroughActor;
	to: WalkthroughActor;
	label: Message;
	detail: Message;
	learns: Message;
	check?: { simulated: Message; real: Message };
}

const STEPS = {
	start: {
		from: 'visitor',
		to: 'browser',
		label: m.showcase_payment_step_start_label,
		detail: m.showcase_payment_step_start_detail,
		learns: m.showcase_payment_step_start_learns,
	},
	request: {
		from: 'browser',
		to: 'server',
		label: m.showcase_payment_step_request_label,
		detail: m.showcase_payment_step_request_detail,
		learns: m.showcase_payment_step_request_learns,
	},
	resend: {
		from: 'browser',
		to: 'server',
		label: m.showcase_payment_step_resend_label,
		detail: m.showcase_payment_step_resend_detail,
		learns: m.showcase_payment_step_resend_learns,
	},
	create_attempt: {
		from: 'server',
		to: 'database',
		label: m.showcase_payment_step_create_attempt_label,
		detail: m.showcase_payment_step_create_attempt_detail,
		learns: m.showcase_payment_step_create_attempt_learns,
	},
	create_checkout: {
		from: 'server',
		to: 'checkout',
		label: m.showcase_payment_step_create_checkout_label,
		detail: m.showcase_payment_step_create_checkout_detail,
		learns: m.showcase_payment_step_create_checkout_learns,
	},
	checkout_link: {
		from: 'checkout',
		to: 'server',
		label: m.showcase_payment_step_checkout_link_label,
		detail: m.showcase_payment_step_checkout_link_detail,
		learns: m.showcase_payment_step_checkout_link_learns,
	},
	redirect: {
		from: 'server',
		to: 'browser',
		label: m.showcase_payment_step_redirect_label,
		detail: m.showcase_payment_step_redirect_detail,
		learns: m.showcase_payment_step_redirect_learns,
	},
	enter_card: {
		from: 'visitor',
		to: 'checkout',
		label: m.showcase_payment_step_enter_card_label,
		detail: m.showcase_payment_step_enter_card_detail,
		learns: m.showcase_payment_step_enter_card_learns,
	},
	approved: {
		from: 'checkout',
		to: 'visitor',
		label: m.showcase_payment_step_approved_label,
		detail: m.showcase_payment_step_approved_detail,
		learns: m.showcase_payment_step_approved_learns,
	},
	declined: {
		from: 'checkout',
		to: 'visitor',
		label: m.showcase_payment_step_declined_label,
		detail: m.showcase_payment_step_declined_detail,
		learns: m.showcase_payment_step_declined_learns,
	},
	cancel: {
		from: 'visitor',
		to: 'checkout',
		label: m.showcase_payment_step_cancel_label,
		detail: m.showcase_payment_step_cancel_detail,
		learns: m.showcase_payment_step_cancel_learns,
	},
	return_success: {
		from: 'checkout',
		to: 'browser',
		label: m.showcase_payment_step_return_success_label,
		detail: m.showcase_payment_step_return_success_detail,
		learns: m.showcase_payment_step_return_success_learns,
	},
	return_cancel: {
		from: 'checkout',
		to: 'browser',
		label: m.showcase_payment_step_return_cancel_label,
		detail: m.showcase_payment_step_return_cancel_detail,
		learns: m.showcase_payment_step_return_cancel_learns,
	},
	ask_status: {
		from: 'browser',
		to: 'server',
		label: m.showcase_payment_step_ask_status_label,
		detail: m.showcase_payment_step_ask_status_detail,
		learns: m.showcase_payment_step_ask_status_learns,
		check: {
			simulated: m.showcase_payment_step_ask_status_simulated,
			real: m.showcase_payment_step_ask_status_real,
		},
	},
	event_paid: {
		from: 'checkout',
		to: 'server',
		label: m.showcase_payment_step_event_paid_label,
		detail: m.showcase_payment_step_event_paid_detail,
		learns: m.showcase_payment_step_event_paid_learns,
	},
	event_expired: {
		from: 'checkout',
		to: 'server',
		label: m.showcase_payment_step_event_expired_label,
		detail: m.showcase_payment_step_event_expired_detail,
		learns: m.showcase_payment_step_event_expired_learns,
	},
	verify: {
		from: 'server',
		to: 'server',
		label: m.showcase_payment_step_verify_label,
		detail: m.showcase_payment_step_verify_detail,
		learns: m.showcase_payment_step_verify_learns,
		check: {
			simulated: m.showcase_payment_step_verify_simulated,
			real: m.showcase_payment_step_verify_real,
		},
	},
	record_paid: {
		from: 'server',
		to: 'database',
		label: m.showcase_payment_step_record_paid_label,
		detail: m.showcase_payment_step_record_paid_detail,
		learns: m.showcase_payment_step_record_paid_learns,
	},
	record_expired: {
		from: 'server',
		to: 'database',
		label: m.showcase_payment_step_record_expired_label,
		detail: m.showcase_payment_step_record_expired_detail,
		learns: m.showcase_payment_step_record_expired_learns,
	},
	confirm: {
		from: 'server',
		to: 'browser',
		label: m.showcase_payment_step_confirm_label,
		detail: m.showcase_payment_step_confirm_detail,
		learns: m.showcase_payment_step_confirm_learns,
	},
	try_again: {
		from: 'visitor',
		to: 'browser',
		label: m.showcase_payment_step_try_again_label,
		detail: m.showcase_payment_step_try_again_detail,
		learns: m.showcase_payment_step_try_again_learns,
	},
	redeliver: {
		from: 'checkout',
		to: 'server',
		label: m.showcase_payment_step_redeliver_label,
		detail: m.showcase_payment_step_redeliver_detail,
		learns: m.showcase_payment_step_redeliver_learns,
	},
	ignore_duplicate: {
		from: 'server',
		to: 'database',
		label: m.showcase_payment_step_ignore_duplicate_label,
		detail: m.showcase_payment_step_ignore_duplicate_detail,
		learns: m.showcase_payment_step_ignore_duplicate_learns,
		check: {
			simulated: m.showcase_payment_step_ignore_duplicate_simulated,
			real: m.showcase_payment_step_ignore_duplicate_real,
		},
	},
	event_late: {
		from: 'checkout',
		to: 'server',
		label: m.showcase_payment_step_event_late_label,
		detail: m.showcase_payment_step_event_late_detail,
		learns: m.showcase_payment_step_event_late_learns,
	},
	already_paid: {
		from: 'server',
		to: 'database',
		label: m.showcase_payment_step_already_paid_label,
		detail: m.showcase_payment_step_already_paid_detail,
		learns: m.showcase_payment_step_already_paid_learns,
	},
} satisfies Record<string, StepKind>;

type StepId = keyof typeof STEPS;

export interface ScriptedStep {
	step: StepId;
	params: StepParams;
	effect?: SimulatedEffect;
}

const FIRST = { attempt: 'A', key: 'K1', session: 'S1', event: '' };
const SECOND = { attempt: 'B', key: 'K2', session: 'S2', event: '' };

function at(step: StepId, params: StepParams, effect?: SimulatedEffect): ScriptedStep {
	return effect ? { step, params, effect } : { step, params };
}

function opening(params: StepParams): ScriptedStep[] {
	return [
		at('request', params),
		at('create_attempt', params, { create: params.attempt }),
		at('create_checkout', params),
		at('checkout_link', params),
		at('redirect', params),
	];
}

function paidBy(params: StepParams, event: string): ScriptedStep[] {
	const evented = { ...params, event };
	return [
		at('event_paid', evented),
		at('verify', evented),
		at('record_paid', evented, { event: { id: event, attempt: params.attempt, type: 'completed_paid' } }),
	];
}

function expiredBy(params: StepParams, event: string): ScriptedStep[] {
	const evented = { ...params, event };
	return [
		at('event_expired', evented),
		at('verify', evented),
		at('record_expired', evented, { event: { id: event, attempt: params.attempt, type: 'expired' } }),
	];
}

const SUCCESS: ScriptedStep[] = [
	at('start', FIRST),
	...opening(FIRST),
	at('enter_card', FIRST),
	at('approved', FIRST),
	at('return_success', FIRST),
	at('ask_status', FIRST),
	...paidBy(FIRST, 'E1'),
	at('confirm', FIRST),
];

export const WALKTHROUGH_SCRIPTS: Record<WalkthroughScenarioId, ScriptedStep[]> = {
	success: SUCCESS,
	decline: [
		at('start', FIRST),
		...opening(FIRST),
		at('enter_card', FIRST),
		at('declined', FIRST),
		at('return_cancel', FIRST),
		at('ask_status', FIRST),
		...expiredBy(FIRST, 'E1'),
	],
	cancel: [
		at('start', FIRST),
		...opening(FIRST),
		at('cancel', FIRST),
		at('return_cancel', FIRST),
		at('ask_status', FIRST),
		...expiredBy(FIRST, 'E1'),
	],
	retry: [
		at('start', FIRST),
		at('request', FIRST),
		at('create_attempt', FIRST, { create: 'A' }),
		at('resend', FIRST),
		at('create_checkout', FIRST),
		at('checkout_link', FIRST),
		at('redirect', FIRST),
		at('enter_card', FIRST),
		at('declined', FIRST),
		at('return_cancel', FIRST),
		at('try_again', SECOND),
		...opening(SECOND),
		at('enter_card', SECOND),
		at('approved', SECOND),
		at('return_success', SECOND),
		...paidBy(SECOND, 'E2'),
		at('confirm', SECOND),
		...expiredBy(FIRST, 'E3'),
	],
	duplicate: [
		...SUCCESS,
		at('redeliver', { ...FIRST, event: 'E1' }),
		at('verify', { ...FIRST, event: 'E1' }),
		at('ignore_duplicate', { ...FIRST, event: 'E1' }, { event: { id: 'E1', attempt: 'A', type: 'completed_paid' } }),
		at('event_late', { ...FIRST, event: 'E2' }),
		at('verify', { ...FIRST, event: 'E2' }),
		at('already_paid', { ...FIRST, event: 'E2' }, { event: { id: 'E2', attempt: 'A', type: 'completed_paid' } }),
	],
};

export type SimulatedEventOutcome = 'applied' | 'duplicate' | 'unchanged';

const EVENT_TARGET: Record<SimulatedEventType, SimulatedAttemptStatus> = { completed_paid: 'paid', expired: 'expired' };

export function simulatedEventOutcome(status: SimulatedAttemptStatus, seen: boolean): SimulatedEventOutcome {
	if (seen) return 'duplicate';
	return status === 'open' ? 'applied' : 'unchanged';
}

interface Ledger {
	attempts: Map<string, SimulatedAttemptStatus>;
	events: Set<string>;
	credits: number;
}

function apply(ledger: Ledger, effect: SimulatedEffect): boolean {
	if ('create' in effect) {
		ledger.attempts.set(effect.create, 'open');
		return true;
	}
	const { id, attempt, type } = effect.event;
	const status = ledger.attempts.get(attempt);
	if (!status) throw new Error(`Scripted event ${id} names unknown attempt ${attempt}`);
	const outcome = simulatedEventOutcome(status, ledger.events.has(id));
	if (outcome === 'duplicate') return false;
	ledger.events.add(id);
	if (outcome === 'unchanged') return true;
	const target = EVENT_TARGET[type];
	ledger.attempts.set(attempt, target);
	if (target === 'paid') ledger.credits += 1;
	return true;
}

function snapshot(ledger: Ledger): SimulatedPaymentState {
	return {
		attempts: [...ledger.attempts].map(([id, status]) => ({ id, status })),
		events: ledger.events.size,
		credits: ledger.credits,
	};
}

export function simulateScript(script: ScriptedStep[]): { state: SimulatedPaymentState; changed: boolean }[] {
	const ledger: Ledger = { attempts: new Map(), events: new Set(), credits: 0 };
	return script.map(({ effect }) => {
		const changed = effect ? apply(ledger, effect) : false;
		return { state: snapshot(ledger), changed };
	});
}

const COPY: Record<WalkthroughCopyKey, (inputs: Record<string, never>, options: { locale: Locale }) => string> = {
	banner_title: m.showcase_payment_banner_title,
	banner_body: m.showcase_payment_banner_body,
	lede: m.showcase_payment_lede,
	scenario_legend: m.showcase_payment_scenario_legend,
	step_of: (_, options) => m.showcase_payment_step_of({ n: '{n}', total: '{total}' }, options),
	previous: m.showcase_payment_previous,
	next: m.showcase_payment_next,
	play: m.showcase_payment_play,
	pause: m.showcase_payment_pause,
	replay: m.showcase_payment_replay,
	reset: m.showcase_payment_reset,
	sequence_heading: m.showcase_payment_sequence_heading,
	step_heading: m.showcase_payment_step_heading,
	knows_heading: m.showcase_payment_knows_heading,
	knows_nothing: m.showcase_payment_knows_nothing,
	state_heading: m.showcase_payment_state_heading,
	state_no_attempt: m.showcase_payment_state_no_attempt,
	state_attempt: (_, options) => m.showcase_payment_state_attempt({ attempt: '{attempt}' }, options),
	state_events: m.showcase_payment_state_events,
	state_credits: m.showcase_payment_state_credits,
	state_changed: m.showcase_payment_state_changed,
	status_open: m.showcase_payment_status_open,
	status_paid: m.showcase_payment_status_paid,
	status_expired: m.showcase_payment_status_expired,
	check_simulated: m.showcase_payment_check_simulated,
	check_real: m.showcase_payment_check_real,
	limits_heading: m.showcase_payment_limits_heading,
};

const ACTORS: Record<WalkthroughActor, { name: Message; role: Message }> = {
	visitor: { name: m.showcase_payment_actor_visitor, role: m.showcase_payment_actor_visitor_role },
	browser: { name: m.showcase_payment_actor_browser, role: m.showcase_payment_actor_browser_role },
	server: { name: m.showcase_payment_actor_server, role: m.showcase_payment_actor_server_role },
	checkout: { name: m.showcase_payment_actor_checkout, role: m.showcase_payment_actor_checkout_role },
	database: { name: m.showcase_payment_actor_database, role: m.showcase_payment_actor_database_role },
};

const SCENARIOS: Record<WalkthroughScenarioId, { label: Message; summary: Message }> = {
	success: { label: m.showcase_payment_scenario_success, summary: m.showcase_payment_scenario_success_summary },
	decline: { label: m.showcase_payment_scenario_decline, summary: m.showcase_payment_scenario_decline_summary },
	cancel: { label: m.showcase_payment_scenario_cancel, summary: m.showcase_payment_scenario_cancel_summary },
	retry: { label: m.showcase_payment_scenario_retry, summary: m.showcase_payment_scenario_retry_summary },
	duplicate: { label: m.showcase_payment_scenario_duplicate, summary: m.showcase_payment_scenario_duplicate_summary },
};

const LIMITS: Message[] = [
	m.showcase_payment_limit_browser_only,
	m.showcase_payment_limit_checks,
	m.showcase_payment_limit_real,
	m.showcase_payment_limit_core,
];

const NO_PARAMS: StepParams = { attempt: '', key: '', session: '', event: '' };

export function paymentWalkthrough(locale: Locale): PaymentWalkthroughProps {
	const options = { locale };
	return {
		copy: Object.fromEntries(Object.entries(COPY).map(([key, message]) => [key, message({}, options)])) as Record<
			WalkthroughCopyKey,
			string
		>,
		actors: WALKTHROUGH_ACTORS.map((id) => ({
			id,
			name: ACTORS[id].name(NO_PARAMS, options),
			role: ACTORS[id].role(NO_PARAMS, options),
		})),
		scenarios: (Object.keys(WALKTHROUGH_SCRIPTS) as WalkthroughScenarioId[]).map((id) => {
			const script = WALKTHROUGH_SCRIPTS[id];
			const states = simulateScript(script);
			return {
				id,
				label: SCENARIOS[id].label(NO_PARAMS, options),
				summary: SCENARIOS[id].summary(NO_PARAMS, options),
				steps: script.map(({ step, params }, index): WalkthroughStep => {
					const kind: StepKind = STEPS[step];
					return {
						from: kind.from,
						to: kind.to,
						label: kind.label(params, options),
						detail: kind.detail(params, options),
						learns: kind.learns(params, options),
						...(kind.check
							? { check: { simulated: kind.check.simulated(params, options), real: kind.check.real(params, options) } }
							: {}),
						...states[index],
					};
				}),
			};
		}),
		limits: LIMITS.map((message) => message(NO_PARAMS, options)),
	};
}
