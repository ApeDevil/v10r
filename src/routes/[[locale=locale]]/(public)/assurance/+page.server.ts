import type { Component } from 'svelte';
import { render } from 'svelte/server';
import type { DocEntry } from '#lib/docs/types.ts';
import { localizeHref } from '#lib/i18n/index.ts';
import { anatomyHref } from '#lib/ontology/atlas-address.ts';
import * as m from '#lib/paraglide/messages.js';
import { baseLocale } from '#lib/paraglide/runtime.js';
import {
	ASSURANCE_SOURCE,
	assuranceDoctrine,
	FORMAL_VERIFICATION_SOURCE,
} from '#lib/server/docs/assurance-doctrine.ts';
import { getManifest } from '#lib/server/docs/loader.ts';
import { ROOT_DOCS } from '#lib/server/docs/markdown-urls.ts';
import { ADAPTATION_KINDS, resourceAdaptation, SAFEGUARD_STATUSES } from '#lib/server/docs/resource-adaptation.ts';
import { DOCTRINE_CATALOGUES, translateDrawing } from '#lib/server/doctrine-translation/index.ts';
import { OPERATION_CRITICALITY, RESOURCE_OPERATIONS } from '#lib/server/entitlement/index.ts';
import { narrateHtml, narrationTemplateHtml, wholeReadingHtml } from '#lib/server/narration/index.ts';
import { docsUrlFor, PATTERN_BY_ID, REGISTRY } from '#lib/server/patterns/index.ts';
import { maturityOf } from '#patterns/schema.ts';
import { disciplineSlots, withoutHydrationMarks } from '../_sections/discipline-slots.ts';
import VShape from './_components/VShape.svelte';
import Distinctions from './_perspectives/Distinctions.svelte';
import Evidence from './_perspectives/Evidence.svelte';
import Formal from './_perspectives/Formal.svelte';
import Invariant from './_perspectives/Invariant.svelte';
import Risk from './_perspectives/Risk.svelte';
import { teachingFigures } from './_perspectives/teaching-figures.ts';
import type { AssuranceView } from './_perspectives/view.ts';
import { assuranceCopy } from './page-copy.ts';
import { ASSURANCE_PERSPECTIVES, type AssurancePerspectiveId } from './perspectives.ts';

const DRAWN: Record<AssurancePerspectiveId, Component<{ view: AssuranceView }>> = {
	distinctions: Distinctions,
	evidence: Evidence,
	invariant: Invariant,
	risk: Risk,
	formal: Formal,
};

const ASSURANCE_RECORDS = [
	'software-assurance',
	'risk-proportionate-assurance',
	'formal-verification',
	'testing-with-simulated-users',
	'testing-infrastructure',
] as const;

const COST_SAFETY_SOURCE = 'docs/stack/ops/cost-safety.md';

const FURTHER = [
	ASSURANCE_SOURCE,
	FORMAL_VERIFICATION_SOURCE,
	'docs/blueprint/testing/strategy.md',
	'docs/foundation/cost-efficient-design.md',
];

export const load = ({ locals }) => {
	const locale = locals.locale;
	const copy = assuranceCopy(locale);
	const served = new Map<string, string>([
		...Object.values(getManifest()).flatMap((entries: DocEntry[]) =>
			entries.map((entry): [string, string] => [entry.sourcePath, entry.title]),
		),
		...ROOT_DOCS.map((doc): [string, string] => [doc.sourcePath, doc.title]),
	]);
	const docHref = (path: string) => {
		const url = docsUrlFor(path, served.has(path));
		return url ? localizeHref(url, { locale }) : null;
	};

	const adaptation = resourceAdaptation();
	const count = (status: string) => adaptation.claims.filter((claim) => claim.status === status).length;
	const statuses = [...SAFEGUARD_STATUSES]
		.reverse()
		.map((status) => ({ status, count: count(status), share: count(status) / adaptation.claims.length }))
		.filter((entry) => entry.count > 0);
	const criticality: AssuranceView['criticality'] = {
		levels: adaptation.criticality.map((row) => ({
			...row,
			operations: RESOURCE_OPERATIONS.filter((operation) => OPERATION_CRITICALITY[operation] === row.level),
		})),
		claims: ADAPTATION_KINDS.map((kind) => ({
			kind,
			rows: adaptation.claims.filter((claim) => claim.kind === kind),
		})).filter((group) => group.rows.length > 0),
		statuses,
		summary: statuses.map((entry) => `${copy[entry.status]}: ${entry.count}`).join(', '),
	};

	const narrated = (html: string) =>
		narrateHtml(
			translateDrawing(withoutHydrationMarks(html), { locale, catalogue: DOCTRINE_CATALOGUES['/assurance'], copy }),
			{ lang: locale, template: false },
		).html;

	const costSafetyHref = docHref(COST_SAFETY_SOURCE);
	const doctrine = assuranceDoctrine();
	const figures = teachingFigures(doctrine, REGISTRY, (id) => localizeHref(anatomyHref(id), { locale }));
	const view: AssuranceView = {
		locale,
		copy,
		doctrine,
		records: ASSURANCE_RECORDS.map((id) => {
			const record = PATTERN_BY_ID.get(id);
			if (!record) throw new Error(`/assurance presents ${id}, which the registry no longer holds`);
			return {
				id,
				title: record.title,
				kind: record.kind,
				maturity: maturityOf(REGISTRY, id),
				href: localizeHref(anatomyHref(id), { locale }),
			};
		}),
		hrefs: {
			doctrine: docHref(ASSURANCE_SOURCE),
			formal: docHref(FORMAL_VERIFICATION_SOURCE),
			pressure: `${localizeHref('/scalability', { locale })}#pressure`,
			costSafety: costSafetyHref
				? { href: costSafetyHref, title: served.get(COST_SAFETY_SOURCE) ?? COST_SAFETY_SOURCE }
				: null,
		},
		criticality,
		figures,
	};

	return {
		title: copy.title,
		copy: {
			title: copy.title,
			tabsAria: copy.tabsAria,
			tabsNote: copy.tabsNote,
			furtherHeading: copy.furtherHeading,
		},
		slots: disciplineSlots('/assurance', locale, {
			Picture: VShape,
			drawing: { copy },
			credoLabel: copy.credoLabel,
			credo: locale === baseLocale ? view.doctrine.credo : m.assurance_credo({}, { locale }),
			background: copy.description,
		}),
		perspectives: ASSURANCE_PERSPECTIVES.map((perspective) => {
			const title = perspective.title({}, { locale });
			return {
				id: perspective.id,
				title,
				question: perspective.question({}, { locale }),
				icon: perspective.icon,
				html: narrated(render(DRAWN[perspective.id], { props: { view } }).body),
			};
		}),
		narrationTemplate: narrationTemplateHtml(locale, 'document'),
		wholeReading: wholeReadingHtml({ targets: [ASSURANCE_PERSPECTIVES[0].id], mode: 'document', label: copy.title }),
		further: FURTHER.flatMap((path) => {
			const href = docHref(path);
			return href ? [{ title: served.get(path) ?? path, href }] : [];
		}),
	};
};
