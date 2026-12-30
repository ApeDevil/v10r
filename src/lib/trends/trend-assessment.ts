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
			id: IdSchema,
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
	reassessment: v.optional(
		v.strictObject({
			cause: v.picklist(['development', 'correction']),
			explanation: TextSchema,
			sources: v.array(IdSchema),
		}),
	),
});

const TrendAssessmentSchema = v.pipe(
	AssessmentShapeSchema,
	v.rawCheck(({ dataset, addIssue }) => {
		if (!dataset.typed) return;
		for (const message of evidenceProblems(dataset.value)) addIssue({ message });
	}),
);

const outcomeFields = {
	forecast: IdSchema,
	basis: TextSchema,
	sources: v.array(TrendSourceSchema),
};

const ForecastOutcomeSchema = v.pipe(
	v.variant('result', [
		v.strictObject({ result: v.literal('happened'), happenedOn: DateSchema, ...outcomeFields }),
		v.strictObject({ result: v.literal('did-not-happen'), ...outcomeFields }),
		v.strictObject({ result: v.literal('unresolved'), evidenceNeeded: TextSchema, ...outcomeFields }),
	]),
	v.rawCheck(({ dataset, addIssue }) => {
		if (!dataset.typed) return;
		for (const message of outcomeProblems(dataset.value)) addIssue({ message });
	}),
);

export const TrendEditionSchema = v.pipe(
	v.strictObject({
		date: DateSchema,
		assessments: v.array(TrendAssessmentSchema),
		forecastOutcomes: v.array(ForecastOutcomeSchema),
	}),
	v.check(
		({ assessments, forecastOutcomes }) => assessments.length + forecastOutcomes.length > 0,
		'an edition without an assessment or an outcome says nothing',
	),
	v.check(({ assessments }) => allDistinct(assessments.map(({ id }) => id)), 'an assessment id appears twice'),
	v.check(
		({ assessments }) => allDistinct(assessments.map(({ forecast }) => forecast.id)),
		'a forecast id appears twice',
	),
	v.check(
		({ forecastOutcomes }) => allDistinct(forecastOutcomes.map(({ forecast }) => forecast)),
		'a forecast has two outcomes',
	),
	v.check(
		({ date, assessments, forecastOutcomes }) =>
			[...assessments, ...forecastOutcomes].every(({ sources }) => sources.every(({ read }) => read <= date)),
		'a source was read after the edition date',
	),
	v.check(
		({ date, assessments }) => assessments.every(({ forecast }) => forecast.latest >= date),
		'a forecast was already over on the edition date',
	),
	v.check(
		({ date, forecastOutcomes }) =>
			forecastOutcomes.every((outcome) => outcome.result !== 'happened' || outcome.happenedOn <= date),
		'an outcome happened after the edition date',
	),
);

export type TrendSource = v.InferOutput<typeof TrendSourceSchema>;
export type TrendAssessment = v.InferOutput<typeof TrendAssessmentSchema>;
export type ForecastOutcome = v.InferOutput<typeof ForecastOutcomeSchema>;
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
	const { attention, maturity, availability, hype, forecast, criteria, sources, reassessment } = assessment;
	const standingOf = new Map(sources.map(({ id, standing }) => [id, standing]));
	const standingsBehind = (criterion: ReadinessCriterion) =>
		criteria[criterion].sources.map((id) => standingOf.get(id));
	const claims = [
		...[attention, maturity, availability, hype, forecast, ...Object.values(criteria)],
		...(reassessment ? [reassessment] : []),
	];
	const cited = new Set(claims.flatMap((claim) => claim.sources));
	const usableNow = criteria['usable-now'].status === 'met';
	const independentlyShown = criteria['independent-evidence'].status === 'met';

	return [
		...sourceProblems(sources),
		...[...cited].filter((id) => !standingOf.has(id)).map((id) => `cites the unlisted source "${id}"`),
		...sources.filter(({ id }) => !cited.has(id)).map(({ id }) => `lists the source "${id}" and never cites it`),
		...(sources.some(({ standing }) => standing === 'primary') ? [] : ['has no primary source']),
		...(usableNow && availability.level === 'none' ? ['is called usable now while nothing is available'] : []),
		...(usableNow && standingsBehind('usable-now').length === 0 ? ['is called usable now without a source'] : []),
		...(independentlyShown && !standingsBehind('independent-evidence').includes('independent')
			? ['claims independent evidence without an independent source']
			: []),
	];
}

function outcomeProblems({ result, sources }: v.InferInput<typeof ForecastOutcomeSchema>): string[] {
	const shown = sources.some(({ standing }) => standing !== 'relayed');
	return [
		...sourceProblems(sources),
		...(result === 'unresolved' || shown ? [] : ['settles a forecast without a primary or independent source']),
	];
}

function sourceProblems(sources: TrendSource[]): string[] {
	return [
		...(allDistinct(sources.map(({ id }) => id)) ? [] : ['a source id appears twice']),
		...sources
			.filter(({ published, read }) => published !== null && published > read)
			.map(({ id }) => `read the source "${id}" before it was published`),
	];
}

function allDistinct(ids: string[]): boolean {
	return new Set(ids).size === ids.length;
}

function isCalendarDate(date: string): boolean {
	const parsed = new Date(`${date}T00:00:00Z`);
	return !Number.isNaN(parsed.getTime()) && parsed.toISOString().startsWith(date);
}
