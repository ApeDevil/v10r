export interface DictationSpot {
	before: string;
	after: string;
}

export function dictationSpot(text: string, caret: number): DictationSpot {
	return { before: text.slice(0, caret), after: text.slice(caret) };
}

export function insertDictation({ before, after }: DictationSpot, transcript: string): { text: string; caret: number } {
	if (!transcript) return { text: before + after, caret: before.length };
	const lead = before && !/\s$/u.test(before) ? ' ' : '';
	const trail = after && !/^[\s.,;:!?)]/u.test(after) ? ' ' : '';
	const upToCaret = before + lead + transcript;
	return { text: upToCaret + trail + after, caret: upToCaret.length };
}
