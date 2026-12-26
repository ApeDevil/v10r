export interface TourStop {
	focus: string | null;
	title: string;
	text: string;
}

interface Link {
	from: string;
	to: string;
}

const LANDMARK_WORDS: Readonly<Record<string, string>> = {
	'cost-efficient-design':
		'A rule for every feature: ask what each use costs before you build it. Many patterns follow from it.',
	'rate-limiting': 'A working part: it caps how often one visitor can do something, so nobody can overload the site.',
	'software-assurance': 'A way to judge: what has been shown to work, how it was shown, and what is still open.',
};

function connected(id: string, links: readonly Link[]): number {
	const others = new Set<string>();
	for (const { from, to } of links) {
		if (from === id) others.add(to);
		if (to === id) others.add(from);
	}
	return others.size;
}

export function atlasTour(
	records: readonly { id: string; title: string }[],
	links: readonly Link[],
	landmarks: readonly string[],
	say: (text: string) => string = (text) => text,
): TourStop[] {
	const titles = new Map(records.map(({ id, title }) => [id, title]));
	return [
		{
			focus: 'everything',
			title: say('This is the whole map'),
			text: say(
				'Each of the # dots is one idea or working part you can reuse. A line means that two of them belong together.',
			).replace('#', String(records.length)),
		},
		...landmarks.map((id) => ({
			focus: id,
			title: titles.get(id) ?? id,
			text: `${say(LANDMARK_WORDS[id] ?? 'One of the best places to start.')} ${say('Connected to # more.').replace('#', String(connected(id, links)))}`,
		})),
		{
			focus: null,
			title: say('Your turn'),
			text: say(
				'Select any dot to see what it is for and what it connects to. Strata, Wheel and Plate draw the same dots in other ways.',
			),
		},
	];
}
