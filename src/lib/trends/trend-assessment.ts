import * as v from 'valibot';

export const READINESS_CRITERIA = [
	'usable-now',
	'independent-evidence',
	'concrete-benefit',
	'favorable-effort',
] as const;
export type ReadinessCriterion = (typeof READINESS_CRITERIA)[number];

const TextSchema = v.pipe(v.string(), v.trim(), v.nonEmpty());
const IdSchema = v.pipe(v.string(), v.regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/));
const DateSchema = v.pipe(v.string(), v.isoDate(), v.check(isCalendarDate, 'names a day that does not exist'));
const LEVELS = ['low', 'moderate', 'high'] as const;
const LevelSchema = v.picklist(LEVELS);
const SourceIdsSchema = v.pipe(v.array(IdSchema), v.minLength(1));

const TrendSourceSchema = v.strictObject({
	id: IdSchema,
	title: TextSchema,
	publisher: TextSchema,
	url: v.pipe(v.string(), v.url(), v.startsWith('https://')),
	published: v.nullable(DateSchema),
	read: DateSchema,
	standing: v.picklist(['primary', 'independent', 'relayed']),
});

const rated = <const Levels extends readonly string[]>(levels: Levels) =>
	v.strictObject({ level: v.picklist(levels), basis: TextSchema, sources: SourceIdsSchema });

const CriterionFindingSchema = v.variant('status', [
	v.strictObject({ status: v.literal('met'), reason: TextSchema, sources: v.array(IdSchema) }),
	v.strictObject({
		status: v.picklist(['unmet', 'unknown']),
		reason: TextSchema,
		evidenceNeeded: TextSchema,
		sources: v.array(IdSchema),
	}),
]);

const AssessmentShapeSchema = v.strictObject({
	id: IdSchema,
	title: TextSchema,
	summary: TextSchema,
	useCase: TextSchema,
	attention: rated(LEVELS),
	maturity: rated(['research', 'experimental', 'released', 'established']),
	availability: rated(['none', 'limited', 'general']),
	hype: v.strictObject({ level: LevelSchema, claimed: TextSchema, shown: TextSchema, sources: SourceIdsSchema }),
	limitations: v.pipe(v.array(TextSchema), v.minLength(1)),
	forecast: v.pipe(
		v.strictObject({
			statement: TextSchema,
			earliest: DateSchema,
			latest: DateSchema,
			confidence: LevelSchema,
			basis: TextSchema,
			sources: SourceIdsSchema,
		}),
		v.check((forecast) => forecast.earliest <= forecast.latest, 'forecast ends before it starts'),
	),
	criteria: v.strictObject({
		'usable-now': CriterionFindingSchema,
		'independent-evidence': CriterionFindingSchema,
		'concrete-benefit': CriterionFindingSchema,
		'favorable-effort': CriterionFindingSchema,
	} satisfies Record<ReadinessCriterion, typeof CriterionFindingSchema>),
	sources: v.pipe(v.array(TrendSourceSchema), v.minLength(1)),
});

const TrendAssessmentSchema = v.pipe(
	AssessmentShapeSchema,
	v.rawCheck(({ dataset, addIssue }) => {
		if (!dataset.typed) return;
		for (const message of evidenceProblems(dataset.value)) addIssue({ message });
	}),
);

export const TrendEditionSchema = v.pipe(
	v.strictObject({ date: DateSchema, assessments: v.pipe(v.array(TrendAssessmentSchema), v.minLength(1)) }),
	v.check(({ assessments }) => allDistinct(assessments.map(({ id }) => id)), 'an assessment id appears twice'),
	v.check(
		({ date, assessments }) => assessments.every(({ sources }) => sources.every(({ read }) => read <= date)),
		'a source was read after the edition date',
	),
);

export type TrendSource = v.InferOutput<typeof TrendSourceSchema>;
export type TrendAssessment = v.InferOutput<typeof TrendAssessmentSchema>;
export type TrendEdition = v.InferOutput<typeof TrendEditionSchema>;

export interface OpenCriterion {
	criterion: ReadinessCriterion;
	status: 'unmet' | 'unknown';
	reason: string;
	evidenceNeeded: string;
}

export type TrendReadiness = { outcome: 'worth-a-decision' } | { outcome: 'watch'; open: OpenCriterion[] };

export function trendReadiness({ criteria }: Pick<TrendAssessment, 'criteria'>): TrendReadiness {
	const open = READINESS_CRITERIA.flatMap((criterion): OpenCriterion[] => {
		const finding = criteria[criterion];
		if (finding.status === 'met') return [];
		const { status, reason, evidenceNeeded } = finding;
		return [{ criterion, status, reason, evidenceNeeded }];
	});
	return open.length === 0 ? { outcome: 'worth-a-decision' } : { outcome: 'watch', open };
}

function evidenceProblems(assessment: v.InferOutput<typeof AssessmentShapeSchema>): string[] {
	const { attention, maturity, availability, hype, forecast, criteria, sources } = assessment;
	const standingOf = new Map(sources.map(({ id, standing }) => [id, standing]));
	const standingsBehind = (criterion: ReadinessCriterion) =>
		criteria[criterion].sources.map((id) => standingOf.get(id));
	const claims = [attention, maturity, availability, hype, forecast, ...Object.values(criteria)];
	const cited = new Set(claims.flatMap((claim) => claim.sources));
	const usableNow = criteria['usable-now'].status === 'met';
	const independentlyShown = criteria['independent-evidence'].status === 'met';

	return [
		...(allDistinct(sources.map(({ id }) => id)) ? [] : ['a source id appears twice']),
		...[...cited].filter((id) => !standingOf.has(id)).map((id) => `cites the unlisted source "${id}"`),
		...sources.filter(({ id }) => !cited.has(id)).map(({ id }) => `lists the source "${id}" and never cites it`),
		...sources
			.filter(({ published, read }) => published !== null && published > read)
			.map(({ id }) => `read the source "${id}" before it was published`),
		...(sources.some(({ standing }) => standing === 'primary') ? [] : ['has no primary source']),
		...(usableNow && availability.level === 'none' ? ['is called usable now while nothing is available'] : []),
		...(usableNow && standingsBehind('usable-now').length === 0 ? ['is called usable now without a source'] : []),
		...(independentlyShown && !standingsBehind('independent-evidence').includes('independent')
			? ['claims independent evidence without an independent source']
			: []),
	];
}

function allDistinct(ids: string[]): boolean {
	return new Set(ids).size === ids.length;
}

function isCalendarDate(date: string): boolean {
	const parsed = new Date(`${date}T00:00:00Z`);
	return !Number.isNaN(parsed.getTime()) && parsed.toISOString().startsWith(date);
}
