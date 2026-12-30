import { ServerError } from '#lib/server/errors/index.ts';

const REFUSAL_STATUS = {
	invalid_cursor: 400,
	tribe_not_open: 404,
	post_not_found: 404,
	post_moderated: 409,
	edit_window_over: 409,
} as const;

export type DiscussionRefusal = keyof typeof REFUSAL_STATUS;

export class DiscussionRefusedError extends ServerError {
	constructor(readonly refusal: DiscussionRefusal) {
		super(refusal, `Discussion refused: ${refusal}`);
		this.name = 'DiscussionRefusedError';
	}

	override toStatus(): number {
		return REFUSAL_STATUS[this.refusal];
	}
}
