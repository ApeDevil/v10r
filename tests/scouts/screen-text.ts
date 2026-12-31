const PART_LENGTH = 6000;
const ADDRESS_LINE = /^\s*- \/url: /;
const EMPTY_LINE = /^\s*(?:- (?:alert|status|paragraph|text))?$/;

/** The accessibility tree of a page, without what a person does not see. */
export const readable = (tree: string): string =>
	tree
		.split('\n')
		.filter((line) => !EMPTY_LINE.test(line) && !ADDRESS_LINE.test(line))
		.join('\n');

/** Cuts a long screen between lines, and says so, because a silent cut would look like a missing control. */
export function partOf(screen: string, part = 1): string {
	const parts = [''];
	for (const line of screen.split('\n')) {
		const current = parts.length - 1;
		if (parts[current] && parts[current].length + line.length > PART_LENGTH) parts.push(line);
		else parts[current] += `${parts[current] && '\n'}${line}`;
	}
	const shown = Math.min(Math.max(part, 1), parts.length);
	if (parts.length === 1) return parts[0];
	return `Part ${shown} of ${parts.length}; \`look\` shows the others.\n${parts[shown - 1]}`;
}

function linesOnlyIn(screen: string, other: string): string[] {
	const left = new Map<string, number>();
	for (const line of other.split('\n')) left.set(line, (left.get(line) ?? 0) + 1);
	return screen.split('\n').filter((line) => {
		const count = left.get(line) ?? 0;
		left.set(line, count - 1);
		return count <= 0;
	});
}

/** What an action changed on the screen, or the whole screen where most of it is another one. */
export function changeOf(before: string, after: string): string {
	if (before === after) return 'Nothing on the screen changed.';
	const added = linesOnlyIn(after, before);
	const gone = linesOnlyIn(before, after);
	if (added.length + gone.length > after.split('\n').length / 2) return `The screen now:\n${partOf(after)}`;
	const told = [];
	if (added.length > 0) told.push(`New on the screen:\n${partOf(added.join('\n'))}`);
	if (gone.length > 0) told.push(`Gone from the screen:\n${partOf(gone.join('\n'))}`);
	return told.join('\n') || 'Only the order on the screen changed.';
}
