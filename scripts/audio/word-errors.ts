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
	if (wanted.length === 0) throw new Error('The expected text has no words to score against.');
	const errors = editDistances(wanted, wordsOf(heard), (index) => index).at(-1) ?? 0;
	return { expectedWords: wanted.length, errors, rate: errors / wanted.length };
}

/**
 * The sentences that no passage of the heard text matches; what is heard before, after or twice does not count.
 * Letters are compared, not words, because a transcriber joins and splits German compounds.
 */
export function missingSentences(sentences: readonly string[], heard: string, limit: number): string[] {
	const got = lettersOf(heard);
	return sentences.filter((sentence) => {
		const wanted = lettersOf(sentence);
		return Math.min(...editDistances(wanted, got, () => 0)) > wanted.length * limit;
	});
}

const lettersOf = (text: string) => [...wordsOf(text).join('')];

/** Errors of `wanted` against `got` up to each place in `got`, where skipping its beginning costs `skipped`. */
function editDistances(wanted: string[], got: string[], skipped: (count: number) => number): number[] {
	let previous = [0, ...got.map((_, index) => skipped(index + 1))];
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
	return previous;
}
