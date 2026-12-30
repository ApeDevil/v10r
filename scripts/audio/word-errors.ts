export interface WordScore {
	expectedWords: number;
	errors: number;
	rate: number;
}

export function wordsOf(text: string): string[] {
	return text
		.normalize('NFKC')
		.toLowerCase()
		.replaceAll('ё', 'е')
		.replaceAll('ß', 'ss')
		.replace(/['’]/g, '')
		.split(/[^\p{L}\p{N}]+/u)
		.filter(Boolean);
}

export function scoreWords(expected: string, heard: string): WordScore {
	const wanted = wordsOf(expected);
	const got = wordsOf(heard);
	if (wanted.length === 0) throw new Error('The expected text has no words to score against.');
	let previous = got.map((_, index) => index + 1);
	previous.unshift(0);
	for (const [row, word] of wanted.entries()) {
		const current = [row + 1];
		for (const [column, candidate] of got.entries()) {
			current.push(
				Math.min(
					(previous[column + 1] ?? 0) + 1,
					(current[column] ?? 0) + 1,
					(previous[column] ?? 0) + (word === candidate ? 0 : 1),
				),
			);
		}
		previous = current;
	}
	const errors = previous.at(-1) ?? 0;
	return { expectedWords: wanted.length, errors, rate: errors / wanted.length };
}
