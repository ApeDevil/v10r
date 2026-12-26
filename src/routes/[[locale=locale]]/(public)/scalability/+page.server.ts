import { render } from 'svelte/server';
import prices from '#lib/ced/prices.json' with { type: 'json' };
import type { PriceList } from '#lib/ced/workload-cost.ts';
import type { DocEntry } from '#lib/docs/types.ts';
import { localizeHref } from '#lib/i18n/index.ts';
import * as m from '#lib/paraglide/messages.js';
import { baseLocale } from '#lib/paraglide/runtime.js';
import { defaultSetting, GROWTH_STEPS, hasHosts, readSetting } from '#lib/scalability/bottleneck-laboratory.ts';
import { DEMAND_BOUNDS, DEMAND_MIX_EXAMPLES } from '#lib/scalability/demand-mix.ts';
import { EVALUATION_LIMITS } from '#lib/scalability/scale-evaluation.ts';
import { getManifest } from '#lib/server/docs/loader.ts';
import { resourceAdaptation } from '#lib/server/docs/resource-adaptation.ts';
import { SCALE_DOCTRINE_SOURCE, scaleDoctrine } from '#lib/server/docs/scale-doctrine.ts';
import {
	catalogueTerms,
	DOCTRINE_CATALOGUES,
	SCALE_MODEL_CATALOGUE,
	translateDrawing,
} from '#lib/server/doctrine-translation/index.ts';
import { narrateHtml, narrationTemplateHtml, wholeReadingHtml } from '#lib/server/narration/index.ts';
import { docsUrlFor } from '#lib/server/patterns/index.ts';
import {
	capacityTransitions,
	NODE_KINDS,
	operationalComplexity,
	PROVIDER_ALLOWANCES,
	REFERENCE_ARCHITECTURE_IDS,
	referenceArchitectures,
} from '#patterns/architecture-engineering/index.ts';
import { disciplineSlots, withoutHydrationMarks } from '../_sections/discipline-slots.ts';
import Doctrine from './_components/Doctrine.svelte';
import Evidence from './_components/Evidence.svelte';
import Pressure from './_components/Pressure.svelte';
import Skyline from './_components/Skyline.svelte';
import Spectrum from './_components/Spectrum.svelte';
import { type ArchitectureFacts, type ScaleEvidence, type SpectrumColumn, scaleCopy } from './page-copy.ts';
import { pressureView } from './pressure.ts';
import { scaleTerm } from './scale-term.ts';

/** The six perspectives, in display order; the first is the default. A perspective is a fragment, never a query. */
const PERSPECTIVES = [
	{ id: 'demand', title: m.scale_tab_demand, question: m.scale_tab_demand_question, icon: 'i-lucide-users' },
	{ id: 'flow', title: m.scale_tab_flow, question: m.scale_tab_flow_question, icon: 'i-lucide-route' },
	{ id: 'capacity', title: m.scale_tab_capacity, question: m.scale_tab_capacity_question, icon: 'i-lucide-gauge' },
	{ id: 'economics', title: m.scale_tab_economics, question: m.scale_tab_economics_question, icon: 'i-lucide-coins' },
	{
		id: 'resilience',
		title: m.scale_tab_resilience,
		question: m.scale_tab_resilience_question,
		icon: 'i-lucide-shield-check',
	},
	{
		id: 'evolution',
		title: m.scale_tab_evolution,
		question: m.scale_tab_evolution_question,
		icon: 'i-lucide-git-compare-arrows',
	},
] as const;

/** The documents a reader goes on to, each the owner of its subject. */
const FURTHER = [
	SCALE_DOCTRINE_SOURCE,
	'docs/blueprint/architecture-engineering/reference-architectures.md',
	'docs/foundation/cost-efficient-design.md',
];

/**
 * The spectrum's cards: each profile's parts, what appears with the move into it and what the move
 * takes away, and the transition that justifies the move (its first criterion's signal).
 */
function spectrumColumns(term: (text: string) => string): SpectrumColumn[] {
	const profiles = referenceArchitectures();
	const transitions = capacityTransitions();
	return profiles.map((profile, index) => {
		const before = index > 0 ? profiles[index - 1] : null;
		const kindsBefore = new Set(before?.model.nodes.map((node) => node.kind) ?? []);
		const kindsHere = new Set(profile.model.nodes.map((node) => node.kind));
		const into = before ? transitions.find((entry) => entry.from === before.id && entry.to === profile.id) : undefined;
		return {
			id: profile.id,
			title: profile.title,
			current: profile.current,
			nodes: profile.model.nodes.map((node) => ({
				id: node.id,
				kind: node.kind,
				label: term(node.label),
				fresh: before !== null && !kindsBefore.has(node.kind),
				hypothetical: profile.realization[node.id] === 'hypothetical',
			})),
			gone: [...kindsBefore].filter((kind) => !kindsHere.has(kind)).map((kind) => term(NODE_KINDS[kind].label)),
			standingUnits: operationalComplexity(profile).standingUnits,
			regions: profile.standing.regions,
			into: into ? { strategies: [...into.strategies], signal: term(into.criteria[0]?.signal ?? '') } : null,
		};
	});
}

// A file like every public page: the doctrine is read in the build from its canonical page, the
// model from `#lib/scalability/` and the reference architectures, prices from the one dated list,
// and the page reads no query, cookie or database. The laboratory's first picture is computed here
// by the same call the browser makes on each change, so a reader without script still sees it.
export const load = ({ locals }) => {
	const locale = locals.locale;
	const copy = scaleCopy(locale);
	const narrated = (html: string) =>
		narrateHtml(
			translateDrawing(withoutHydrationMarks(html), { locale, catalogue: DOCTRINE_CATALOGUES['/scalability'], copy }),
			{ lang: locale, template: false },
		).html;
	const terms = catalogueTerms(SCALE_MODEL_CATALOGUE, locale);
	const doctrine = scaleDoctrine();
	const columns = spectrumColumns((text) => scaleTerm(terms, text));
	const published = new Set(
		Object.values(getManifest()).flatMap((entries: DocEntry[]) => entries.map((entry) => entry.sourcePath)),
	);
	const titles = new Map(
		Object.values(getManifest()).flatMap((entries: DocEntry[]) =>
			entries.map((entry): [string, string] => [entry.sourcePath, entry.title]),
		),
	);
	const docHref = (path: string) => {
		const url = docsUrlFor(path, published.has(path));
		return url ? localizeHref(url, { locale }) : null;
	};

	const setting = defaultSetting();
	const reading = readSetting(setting, prices as PriceList);
	if (!reading.evaluation) throw new Error('The first picture of the bottleneck laboratory is refused by the model');
	const profiles = referenceArchitectures();
	const facts: ArchitectureFacts[] = profiles.map((profile) => ({
		id: profile.id,
		flows: profile.flows,
		hasHosts: hasHosts(profile.id),
		hostsPerRegion: profile.standing.hostsPerRegion,
	}));
	const reference = profiles.find((profile) => profile.current);
	if (!reference) throw new Error('No reference architecture is current Velociraptor');
	const further = FURTHER.flatMap((path) => {
		const href = docHref(path);
		return href ? [{ title: titles.get(path) ?? path, href }] : [];
	});
	const links = {
		ced: localizeHref('/cost-efficiency', { locale }),
		studio: localizeHref('/studio/architecture', { locale }),
	};
	const evidence: ScaleEvidence = {
		allowances: PROVIDER_ALLOWANCES.map((allowance) => ({
			id: allowance.id,
			resource: allowance.resource,
			amount: allowance.amount,
			unit: allowance.unit,
			kind: allowance.kind,
			checked: allowance.checked,
			source: allowance.source,
		})),
		reference: {
			title: reference.title,
			work: reference.sessionWork.note,
			workKind: reference.sessionWork.basis,
			standing: reference.standing.note,
			standingKind: reference.standing.basis,
			assumptions: reference.assumptions,
		},
		limits: [...EVALUATION_LIMITS],
		pricesChecked: prices.checked,
		revision: `${copy.evidenceChecked} ${[...new Set(PROVIDER_ALLOWANCES.map((allowance) => allowance.checked))].sort().at(-1)} (allowances) · ${prices.checked} (prices)`,
	};

	return {
		title: copy.title,
		copy,
		terms,
		slots: disciplineSlots('/scalability', locale, {
			Picture: Skyline,
			drawing: {
				profiles: columns.map((column) => ({
					id: column.id,
					name: copy.architectures[column.id],
					current: column.current,
					parts: column.nodes.length,
					standing: column.standingUnits,
				})),
				words: {
					aria: m.scale_lead_aria({}, { locale }),
					parts: m.scale_lead_parts({}, { locale }),
					standing: m.scale_lead_standing({}, { locale }),
					here: m.scale_lead_here({}, { locale }),
				},
			},
			credoLabel: m.scale_credo_label({}, { locale }),
			credo: locale === baseLocale ? doctrine.credo : m.scale_credo({}, { locale }),
			background: m.scale_description({}, { locale }),
		}),
		spectrum: withoutHydrationMarks(render(Spectrum, { props: { columns, copy } }).body),
		perspectives: PERSPECTIVES.map((perspective) => ({
			id: perspective.id,
			title: perspective.title({}, { locale }),
			question: perspective.question({}, { locale }),
			icon: perspective.icon,
		})),
		architectureIds: [...REFERENCE_ARCHITECTURE_IDS],
		facts,
		examples: DEMAND_MIX_EXAMPLES.map((example) => example.id),
		examplePeaks: Object.fromEntries(
			DEMAND_MIX_EXAMPLES.map((example) => [example.id, example.mix.peakToAverage]),
		) as Record<string, number>,
		growthSteps: [...GROWTH_STEPS],
		bounds: DEMAND_BOUNDS,
		setting,
		reading,
		// The laboratory's dated price list travels in the file's data, not in its script.
		prices,
		doctrineHtml: narrated(render(Doctrine, { props: { doctrine, heading: copy.rulesHeading } }).body),
		evidenceHtml: narrated(
			render(Pressure, { props: { pressure: pressureView(resourceAdaptation(), locale) } }).body +
				render(Evidence, {
					props: {
						evidence,
						further,
						links,
						copy,
						locale,
						navCed: m.nav_ced({}, { locale }),
						navStudio: m.nav_studio({}, { locale }),
					},
				}).body,
		),
		narrationTemplate: narrationTemplateHtml(locale, 'document'),
		wholeReading: wholeReadingHtml({
			targets: ['discipline-lead', 'scale-reading'],
			mode: 'document',
			label: copy.title,
		}),
		pricesChecked: prices.checked,
	};
};
