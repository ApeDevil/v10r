/**
 * The three-way merge of a document made of independent named fields, for `rebase` of the document
 * autosave. A field only one side changed keeps that change; a field both changed differently is
 * contested, and there is no content to save until the user has chosen for each of them. A choice
 * holds for the two values it was made between, so a third write asks again.
 *
 * Fields that are only valid together (a unit and its amount) belong in one field.
 */
import { canonicalJson } from '#lib/utils/canonical-json.ts';

export interface ContestedField {
	field: string;
	/** `undefined` where that side has no such field. */
	mine: unknown;
	theirs: unknown;
}

export interface FieldChoice extends ContestedField {
	keep: 'mine' | 'theirs';
}

export interface FieldMergeSides<T> {
	/** Undefined when unknown, after a stale draft was adopted: every difference is then contested. */
	base: T | undefined;
	local: T;
	remote: T;
	/** Saves without an answer, any of which the server may have stored. */
	sent: readonly T[];
}

export type FieldMerge<T> = { content: T; contested: [] } | { content: null; contested: ContestedField[] };

const same = (a: unknown, b: unknown) => canonicalJson(a) === canonicalJson(b);

export function mergeFields<T extends object>(
	{ base, local, remote, sent }: FieldMergeSides<T>,
	choices: readonly FieldChoice[] = [],
): FieldMerge<T> {
	const read = (side: T, field: string): unknown => (Object.hasOwn(side, field) ? side[field as keyof T] : undefined);
	const merged: [string, unknown][] = [];
	const contested: ContestedField[] = [];

	for (const field of new Set([...Object.keys(remote), ...Object.keys(local)])) {
		const mine = read(local, field);
		const theirs = read(remote, field);
		const ownStates = [...(base === undefined ? [] : [base]), ...sent].map((state) => read(state, field));
		const onlyMineChanged = ownStates.some((state) => same(state, theirs));
		const onlyTheirsChanged = base !== undefined && ownStates.every((state) => same(state, mine));
		const choice = choices.find((made) => made.field === field && same(made.mine, mine) && same(made.theirs, theirs));

		let value = mine;
		if (!same(mine, theirs) && !onlyMineChanged) {
			if (onlyTheirsChanged || choice?.keep === 'theirs') value = theirs;
			else if (!choice) contested.push({ field, mine, theirs });
		}
		if (value !== undefined) merged.push([field, value]);
	}

	return contested.length > 0
		? { content: null, contested }
		: { content: Object.fromEntries(merged) as T, contested: [] };
}
