const MUCH_CHARACTERS = 200;
const MUCH_SHARE = 1 / 3;
const WORD = /\S+/gu;

function changedPart(before: string, after: string): [string, string] {
	const shorter = Math.min(before.length, after.length);
	let start = 0;
	while (start < shorter && before[start] === after[start]) start++;
	let end = 0;
	while (end < shorter - start && before[before.length - 1 - end] === after[after.length - 1 - end]) end++;
	return [before.slice(start, before.length - end), after.slice(start, after.length - end)];
}

/** Whether a person who replaced `before` by mistake would miss much of it. Words that only moved are not gone. */
export function losesMuch(before: string, after: string): boolean {
	const [gone, came] = changedPart(before, after);
	const much = Math.min(MUCH_CHARACTERS, before.length * MUCH_SHARE);
	if (gone.length <= much) return false;
	const kept = new Map<string, number>();
	for (const [word] of came.matchAll(WORD)) kept.set(word, (kept.get(word) ?? 0) + 1);
	let missed = 0;
	for (const [word] of gone.matchAll(WORD)) {
		const left = kept.get(word) ?? 0;
		if (left > 0) kept.set(word, left - 1);
		else missed += word.length;
	}
	return missed > much;
}
