import { ServerError } from '#lib/server/errors/index.ts';

const REPORTING_REFUSALS = {
	content_not_found: { status: 404, message: 'This contribution no longer exists' },
	own_content: { status: 409, message: 'You cannot report what you wrote yourself' },
	content_removed: { status: 409, message: 'An administrator has already removed this' },
	decision_not_found: { status: 404, message: 'There is no such decision about something of yours' },
	appeal_closed: { status: 409, message: 'This decision no longer applies' },
	already_appealed: { status: 409, message: 'This decision was already appealed' },
	decision_outdated: { status: 409, message: 'The contribution has changed since; this decision no longer fits it' },
	nothing_to_decide: { status: 409, message: 'No report or appeal is waiting here any more' },
} as const;

export type ReportingRefusal = keyof typeof REPORTING_REFUSALS;

export class ReportingRefusedError extends ServerError {
	constructor(readonly refusal: ReportingRefusal) {
		super(refusal, REPORTING_REFUSALS[refusal].message);
		this.name = 'ReportingRefusedError';
	}

	override toStatus(): number {
		return REPORTING_REFUSALS[this.refusal].status;
	}
}
