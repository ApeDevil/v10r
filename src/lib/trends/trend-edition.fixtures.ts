import type { TrendAssessment, TrendSource } from './trend-assessment.ts';

export const EDITION_DATE = '2026-12-30';

export const source = (id: string, standing: TrendSource['standing'], read = EDITION_DATE): TrendSource => ({
	id,
	title: `Report ${id}`,
	publisher: 'Example publisher',
	url: `https://example.com/${id}`,
	published: '2026-12-01',
	read,
	standing,
});

export const ready = (): TrendAssessment => ({
	id: 'ready-tool',
	title: 'Ready tool',
	summary: 'A released tool.',
	useCase: 'Replace a slow step of the build.',
	attention: { level: 'low', basis: 'Two reports.', sources: ['maker'] },
	maturity: { level: 'released', basis: 'A stable release.', sources: ['maker'] },
	availability: { level: 'general', basis: 'On npm.', sources: ['maker'] },
	hype: { level: 'low', claimed: 'Twice as fast.', shown: 'Nearly twice as fast.', sources: ['maker', 'user'] },
	limitations: ['Needs a current runtime.'],
	forecast: {
		id: 'interface-kept',
		statement: 'The next major version keeps the interface.',
		earliest: '2027-01-01',
		latest: '2027-12-31',
		confidence: 'moderate',
		basis: 'The published roadmap.',
		sources: ['maker'],
	},
	criteria: {
		'usable-now': { status: 'met', reason: 'It is released.', sources: ['maker'] },
		'independent-evidence': { status: 'met', reason: 'A user measured it.', sources: ['user'] },
		'concrete-benefit': { status: 'met', reason: 'The build step takes half the time.', sources: [] },
		'favorable-effort': { status: 'met', reason: 'One dependency is exchanged.', sources: [] },
	},
	sources: [source('maker', 'primary'), source('user', 'independent')],
});
