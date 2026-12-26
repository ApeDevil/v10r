export interface SearchablePattern {
	title: string;
	plain: string;
	terms: string;
}

const MIN_STEM = 4;

const plainText = (text: string) => ` ${text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ')} `;

const stem = (word: string) => (word.length > MIN_STEM && word.endsWith('s') ? word.slice(0, -1) : word);

function wordRank(pattern: SearchablePattern, word: string): number {
	if (plainText(pattern.title).includes(` ${word}`)) return 3;
	if (plainText(pattern.plain).includes(` ${word}`)) return 2;
	return ` ${pattern.terms}`.includes(` ${word}`) ? 1 : 0;
}

export function searchPatterns<Pattern extends SearchablePattern>(patterns: Pattern[], query: string): Pattern[] {
	const words = plainText(query).trim().split(' ').filter(Boolean).map(stem);
	if (words.length === 0) return patterns;
	const ranked = patterns.map((pattern) => {
		const ranks = words.map((word) => wordRank(pattern, word));
		return { pattern, matched: ranks.filter(Boolean).length, rank: ranks.reduce((sum, rank) => sum + rank, 0) };
	});
	const most = Math.max(...ranked.map((entry) => entry.matched));
	return ranked
		.filter((entry) => entry.matched > 0 && entry.matched === most)
		.sort((a, b) => b.rank - a.rank)
		.map((entry) => entry.pattern);
}
