import { error } from '@sveltejs/kit';
import type { Component } from 'svelte';
import { render } from 'svelte/server';
import { AMPLIFICATION_BACKING, type AmplificationExampleId } from '#lib/ced/amplification.ts';
import { boundedClasses } from '#lib/ced/movement-census.ts';
import prices from '#lib/ced/prices.json' with { type: 'json' };
import { CED_PERSPECTIVES, CED_SECTIONS, type CedPerspectiveId, type CedSectionId } from '#lib/ced/sections.ts';
import type { DocEntry } from '#lib/docs/types.ts';
import { formatNumber } from '#lib/i18n/formatting.ts';
import { localizeHref } from '#lib/i18n/index.ts';
import { anatomyHref } from '#lib/ontology/atlas-address.ts';
import * as m from '#lib/paraglide/messages.js';
import { baseLocale } from '#lib/paraglide/runtime.js';
import { DAILY_TOKEN_CAP, OUTAGE_INSTANCE_TOKEN_CAP, SITE_DAILY_TOKEN_CAP } from '#lib/server/ai/config.ts';
import { allocationLenses, costDiscipline, costEvidence, dataLenses } from '#lib/server/docs/cost-discipline.ts';
import { getManifest } from '#lib/server/docs/loader.ts';
import { resourceAdaptation } from '#lib/server/docs/resource-adaptation.ts';
import { catalogueTerms, DOCTRINE_CATALOGUES, translateDrawing } from '#lib/server/doctrine-translation/index.ts';
import { DYNAMIC_RENDER_BUDGET, RENDER_BUDGET } from '#lib/server/http/render-budget.ts';
import { narrateHtml, narrationTemplateHtml, wholeReadingHtml } from '#lib/server/narration/index.ts';
import { principleView } from '#lib/server/patterns/index.ts';
import budgets from '#lib/server/perf/budgets.json' with { type: 'json' };
import { disciplineSlots, withoutHydrationMarks } from '../_sections/discipline-slots.ts';
import CostEquation from './_components/CostEquation.svelte';
import Contracts from './_perspectives/Contracts.svelte';
import Evidence from './_perspectives/Evidence.svelte';
import Exposure from './_perspectives/Exposure.svelte';
import Flow from './_perspectives/Flow.svelte';
import Movement from './_perspectives/Movement.svelte';
import Overview from './_perspectives/Overview.svelte';
import References from './_perspectives/References.svelte';
import Tradeoffs from './_perspectives/Tradeoffs.svelte';
import { type CedView, cedView } from './_perspectives/view.ts';
import { costEquation } from './cost-equation.ts';
import { cedCopy } from './page-copy.ts';

/**
 * Each perspective is drawn here, in the build, with `svelte/server`, and placed by the page as
 * HTML: its markup travels in the file and its data once, not as component code in the script every
 * visitor of the page downloads. The page's script holds only the tabs and the lazily loaded lab.
 */
const DRAWN: Record<CedPerspectiveId, Component<{ view: CedView }>> = {
	overview: Overview,
	flow: Flow,
	exposure: Exposure,
	tradeoffs: Tradeoffs,
	contracts: Contracts,
	evidence: Evidence,
};

/** The registry record this page presents; the page is its public face beside the Ontology Atlas. */
const PRINCIPLE_ID = 'cost-efficient-design';

/**
 * The references the Cost Engineering Lab stands on: files by default, a cache in front of a render,
 * a cost claim held by a gate, the payload ratchet. Each must stay a reference of the principle;
 * the build stops here when one is no longer, instead of the lab linking a record that says otherwise.
 */
const LAB_RECORD_IDS = [
	'static-delivery',
	'hierarchical-cache',
	'resource-consumption-contract',
	'performance-budget-ratchet',
];

// A file like every public page: everything here is read at build time from the canonical
// documentation, the pattern registry and the declared limits, and the page reads no query, cookie
// or database. Its words are resolved here too, in the locale being built (`page-copy.ts`).
export const load = ({ locals }) => {
	const published = new Set(
		Object.values(getManifest()).flatMap((entries: DocEntry[]) => entries.map((entry) => entry.sourcePath)),
	);
	const principle = principleView(PRINCIPLE_ID, (path) => published.has(path));
	if (!principle) error(500, `The registry has no principle "${PRINCIPLE_ID}"`);
	const referenced = (ids: readonly string[]) =>
		ids.map((id) => {
			const record = principle.references.find((reference) => reference.id === id);
			if (!record) error(500, `"${PRINCIPLE_ID}" no longer references ${id}`);
			return { id: record.id, title: record.title, why: record.why };
		});

	const discipline = costDiscipline();
	const amplification = Object.entries(AMPLIFICATION_BACKING).map(([id, backing]) => {
		const contract = backing.contract
			? discipline.contracts.find((row) => row.where.includes(backing.contract as string))
			: null;
		if (contract === undefined) error(500, `The contract table no longer declares ${backing.contract}`);
		return { id: id as AmplificationExampleId, records: referenced(backing.records), contract };
	});

	const locale = locals.locale;
	const copy = cedCopy(prices, locale);
	// The labels say "a minute": the build stops when a declared window changes under them.
	if (RENDER_BUDGET.window !== '1 m' || DYNAMIC_RENDER_BUDGET.window !== '1 m')
		error(500, 'A render budget no longer counts per minute');
	const limit = (name: string, value: number, shared: boolean, where: string) => ({
		name,
		value: formatNumber(value, locale),
		counted: shared ? copy.limits.shared : copy.limits.instance,
		where,
	});

	const titles = {} as Record<CedSectionId, string>;
	for (const section of CED_SECTIONS) titles[section.id] = section.title({}, { locale });
	const limits = [
		limit(copy.limits.render, RENDER_BUDGET.renders, false, 'RENDER_BUDGET · src/lib/server/http/render-budget.ts'),
		limit(
			copy.limits.dynamic,
			DYNAMIC_RENDER_BUDGET.renders,
			false,
			'DYNAMIC_RENDER_BUDGET · src/lib/server/http/render-budget.ts',
		),
		limit(copy.limits.accountTokens, DAILY_TOKEN_CAP, true, 'DAILY_TOKEN_CAP · src/lib/server/ai/config.ts'),
		limit(copy.limits.siteTokens, SITE_DAILY_TOKEN_CAP, true, 'SITE_DAILY_TOKEN_CAP · src/lib/server/ai/config.ts'),
		limit(
			copy.limits.outageTokens,
			OUTAGE_INSTANCE_TOKEN_CAP,
			false,
			'OUTAGE_INSTANCE_TOKEN_CAP · src/lib/server/ai/config.ts',
		),
	];
	const contract = (word: string) => {
		const row = discipline.contracts.find((entry) => entry.where.includes(word));
		if (!row) error(500, `The contract table no longer declares ${word}`);
		return row;
	};
	const view = cedView({
		locale,
		copy,
		discipline,
		evidence: costEvidence(),
		principle,
		titles,
		prices,
		limits,
		referenced,
		contract,
		lenses: dataLenses(),
		bounded: boundedClasses(budgets.ceilings),
		allocation: allocationLenses(),
		adaptation: resourceAdaptation(),
	});
	const href = (path: string) => localizeHref(path, { locale });
	// Read aloud decides from the drawn text itself (`#lib/server/narration/`): a substantial section
	// gets a control beside its heading; the header holds one that reads the perspective in view. The
	// page places the one template.
	const catalogue = DOCTRINE_CATALOGUES['/cost-efficiency'];
	const terms = catalogueTerms(catalogue, locale);
	const narrated = (html: string) =>
		narrateHtml(translateDrawing(withoutHydrationMarks(html), { locale, catalogue, copy }), {
			lang: locale,
			template: false,
		}).html;
	const disciplineDoc = principle.docs.find((doc) => doc.path.endsWith('cost-efficient-design.md'))?.href;

	return {
		title: copy.page.title,
		/** The page's own words, the lab's and the examples' (`page-copy.ts`); the perspectives carry theirs as drawn. */
		copy: { page: copy.page, lab: copy.lab, amplification: copy.amplification, examples: copy.examples },
		slots: disciplineSlots('/cost-efficiency', locale, {
			Picture: CostEquation,
			drawing: { equation: costEquation(discipline, locale) },
			credoLabel: m.ced_credo_label({}, { locale }),
			credo: locale === baseLocale ? discipline.credo : m.ced_credo({}, { locale }),
			background: m.ced_description({}, { locale }),
		}),
		growth: discipline.growth.map((row) => ({ growth: terms[row.growth] ?? row.growth, defect: row.defect })),
		/** Said by the browser-drawn parts above what they quote from English records; none in English. */
		referenceNote: locale === baseLocale ? null : m.nav_discipline_reference_note({}, { locale }),
		perspectives: CED_PERSPECTIVES.map((perspective) => ({
			id: perspective.id,
			title: perspective.title({}, { locale }),
			question: perspective.question({}, { locale }),
			icon: perspective.icon,
			sections: perspective.sections,
			html: narrated(render(DRAWN[perspective.id], { props: { view } }).body),
			/** What the perspective shows after its lazily loaded part: Trade-offs' data lenses, after the lab. */
			after: perspective.id === 'tradeoffs' ? narrated(render(Movement, { props: { view } }).body) : null,
		})),
		references: narrated(
			render(References, {
				props: { view, recordHref: (id: string) => href(anatomyHref(id)), docHref: href },
			}).body,
		),
		narrationTemplate: narrationTemplateHtml(locale, 'document'),
		wholeReading: wholeReadingHtml({ targets: [CED_PERSPECTIVES[0].id], mode: 'document', label: copy.page.title }),
		labTitle: titles.lab,
		amplificationTitle: titles.amplification,
		contractsHref: disciplineDoc ?? null,
		labRecords: referenced(LAB_RECORD_IDS),
		// The lab's dated price list travels in the file's data, not in its script.
		prices,
		amplification,
		/** The per-instance limit the scale-out example starts from: the declared render budget. */
		instanceLimit: RENDER_BUDGET.renders,
	};
};
