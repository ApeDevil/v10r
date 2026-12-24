export interface Counted {
	lines: number;
	words: number;
	distinct: number;
	top: [string, number][];
}

export async function count(file: Blob): Promise<Counted> {
	const reader = file
		.stream()
		.pipeThrough(new TextDecoderStream('utf-8', { fatal: true }))
		.getReader();
	const counts = new Map<string, number>();
	let [lines, words, rest, last] = [0, 0, '', ''];
	const add = (word: string) => {
		if (word === '') return;
		words++;
		counts.set(word, (counts.get(word) ?? 0) + 1);
	};
	for (let part = await reader.read(); !part.done; part = await reader.read()) {
		const text = part.value;
		for (let at = text.indexOf('\n'); at >= 0; at = text.indexOf('\n', at + 1)) lines++;
		last = text.at(-1) ?? last;
		const pieces = (rest + text).split(/\s+/u);
		rest = pieces.pop() ?? '';
		for (const word of pieces) add(word);
	}
	add(rest);
	if (last !== '' && last !== '\n') lines++;
	const top = [...counts].sort(([one, a], [other, b]) => b - a || (one < other ? -1 : 1)).slice(0, 10);
	return { lines, words, distinct: counts.size, top };
}
