import type { Locale } from '#lib/i18n/index.ts';
import * as m from '#lib/paraglide/messages.js';
import { REGISTRY } from '#lib/server/patterns/index.ts';
import { verificationOf } from '#patterns/schema.ts';

const STEPS = 5;

function tourCopy(locale: Locale) {
	const opts = { locale };
	const step = (number: number) => m.tour_step({ number, total: STEPS }, opts);
	return {
		title: m.tour_title({}, opts),
		lead: m.tour_lead({}, opts),
		home: m.nav_home({}, opts),
		form: {
			label: m.tour_form_label({}, opts),
			value: m.tour_form_value({}, opts),
			save: m.tour_form_save({}, opts),
			note: m.tour_form_note({}, opts),
		},
		problem: { step: step(1), title: m.tour_problem_title({}, opts), body: m.tour_problem_body({}, opts) },
		live: {
			step: step(2),
			title: m.tour_live_title({}, opts),
			body: m.tour_live_body({}, opts),
			message: m.tour_live_message({}, opts),
		},
		card: {
			step: step(3),
			title: m.tour_card_title({}, opts),
			body: m.tour_card_body({}, opts),
			name: m.tour_card_name({}, opts),
			what: m.tour_card_what({}, opts),
			useLabel: m.tour_card_use_label({}, opts),
			use: m.tour_card_use({}, opts),
			avoidLabel: m.tour_card_avoid_label({}, opts),
			avoid: m.tour_card_avoid({}, opts),
			open: m.tour_card_open({}, opts),
		},
		agent: {
			step: step(4),
			title: m.tour_agent_title({}, opts),
			body: m.tour_agent_body({}, opts),
			prompt: m.tour_agent_prompt({}, opts),
			does: [m.tour_agent_find({}, opts), m.tour_agent_adapt({}, opts), m.tour_agent_own({}, opts)],
		},
		proof: {
			step: step(5),
			title: m.tour_proof_title({}, opts),
			body: m.tour_proof_body({}, opts),
			claim: m.tour_proof_claim({}, opts),
			passed: m.tour_proof_passed({}, opts),
			open: m.tour_proof_open({}, opts),
			adapt: m.tour_proof_adapt({}, opts),
		},
		end: {
			title: m.tour_end_title({}, opts),
			answers: [
				{ question: m.tour_end_what_label({}, opts), answer: m.tour_end_what({}, opts) },
				{ question: m.tour_end_who_label({}, opts), answer: m.tour_end_who({}, opts) },
				{ question: m.tour_end_next_label({}, opts), answer: m.tour_end_next({}, opts) },
			],
			browse: m.tour_end_browse({}, opts),
			agent: m.tour_end_agent({}, opts),
			showcases: m.tour_end_showcases({}, opts),
		},
	};
}

function lifetimeCheckPassed(): boolean {
	const check = verificationOf(REGISTRY, 'toasts')?.evidence.find(
		(entry) => entry.evidence === 'toasts/toast-lifetime',
	);
	return check?.counts === true && check.result === 'passed';
}

export const load = ({ locals: { locale } }) => {
	const copy = tourCopy(locale);
	return { title: copy.title, copy, checkPassed: lifetimeCheckPassed() };
};
