import { error } from '@sveltejs/kit';
import type { Component } from 'svelte';
import { render } from 'svelte/server';
import type { DocEntry } from '#lib/docs/types.ts';
import { formatNumber } from '#lib/i18n/formatting.ts';
import { localizeHref } from '#lib/i18n/index.ts';
import * as m from '#lib/paraglide/messages.js';
import { baseLocale } from '#lib/paraglide/runtime.js';
import { readAloudLabels } from '#lib/read-aloud/labels.ts';
import { getManifest } from '#lib/server/docs/loader.ts';
import { ROOT_DOCS } from '#lib/server/docs/markdown-urls.ts';
import { SELF_EXPRESSIVE_SOURCE, selfExpressiveDoctrine } from '#lib/server/docs/self-expressive-doctrine.ts';
import { DOCTRINE_CATALOGUES, translateDrawing } from '#lib/server/doctrine-translation/index.ts';
import { narrationTemplateHtml, wholeReadingHtml } from '#lib/server/narration/index.ts';
import { docsUrlFor } from '#lib/server/patterns/index.ts';
import { retentionSchedule } from '#lib/server/retention/index.ts';
import { disciplineSlots, withoutHydrationMarks } from '../_sections/discipline-slots.ts';
import GrowthLoop from './_components/GrowthLoop.svelte';
import Cultivation from './_perspectives/Cultivation.svelte';
import Expression from './_perspectives/Expression.svelte';
import Health from './_perspectives/Health.svelte';
import Knowledge from './_perspectives/Knowledge.svelte';
import Philosophy from './_perspectives/Philosophy.svelte';
import Structure from './_perspectives/Structure.svelte';
import type { GardenView } from './_perspectives/view.ts';
import { EXPRESSION_EXAMPLES } from './expression-examples.ts';
import { gardenCopy } from './page-copy.ts';
import { GARDEN_PERSPECTIVES, type GardenPerspectiveId } from './perspectives.ts';

/**
 * Each perspective is drawn here, in the build, with `svelte/server`, and placed by the page as HTML,
 * as `/cost-efficiency` does: the markup travels in the file and the page's script holds only the tabs.
 */
const DRAWN: Record<GardenPerspectiveId, Component<{ view: GardenView }>> = {
	philosophy: Philosophy,
	structure: Structure,
	knowledge: Knowledge,
	expression: Expression,
	cultivation: Cultivation,
	health: Health,
};

/** The documents a reader goes on to, each the owner of its subject. */
const FURTHER = [
	SELF_EXPRESSIVE_SOURCE,
	'docs/foundation/comment-free-codebase-adoption.md',
	'docs/foundation/self-expressive-refactoring.md',
	'docs/codebase-organization.md',
	'docs/foundation/cost-efficient-design.md',
];

// A file like every public page: the doctrine is read in the build from its canonical page, the
// figures from the code that owns them, and the page reads no query, cookie or database.
export const load = ({ locals }) => {
	const locale = locals.locale;
	const copy = gardenCopy(locale);
	const doctrine = selfExpressiveDoctrine();
	/** Every served document's title by its source: the manifest's, and the repository-root ones. */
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
	const translated = (html: string) =>
		translateDrawing(html, { locale, catalogue: DOCTRINE_CATALOGUES['/code-garden'], copy });
	const reportedComments = doctrine.facets.find((facet) => facet.facet === 'Comment-free by default')?.enforcedBy;
	if (!reportedComments) error(500, `${SELF_EXPRESSIVE_SOURCE} no longer has the facet "Comment-free by default"`);
	const gates = new Set([
		...doctrine.gates.map((gate) => gate.gate),
		...doctrine.health.flatMap((signal) => signal.heldBy ?? []),
	]);

	const view: GardenView = {
		copy,
		doctrine,
		examples: EXPRESSION_EXAMPLES,
		hrefs: {
			ontology: localizeHref('/ontology', { locale }),
			ced: localizeHref('/cost-efficiency', { locale }),
			doctrine: docHref(SELF_EXPRESSIVE_SOURCE),
		},
		measured: {
			retentionRules: formatNumber(retentionSchedule.length, locale),
			gatesNamed: formatNumber(gates.size, locale),
		},
		reportedComments,
		readAloud: (section) => readAloudLabels(section, locale),
	};

	return {
		title: copy.title,
		/** The page's own words; the perspectives carry theirs as drawn. */
		copy: {
			title: copy.title,
			tabsAria: copy.tabsAria,
			tabsNote: copy.tabsNote,
			furtherHeading: copy.furtherHeading,
		},
		slots: disciplineSlots('/code-garden', locale, {
			Picture: GrowthLoop,
			drawing: { copy },
			credoLabel: copy.credoLabel,
			credo: locale === baseLocale ? doctrine.gardenCredo : m.garden_credo({}, { locale }),
		}),
		perspectives: GARDEN_PERSPECTIVES.map((perspective) => ({
			id: perspective.id,
			title: perspective.title({}, { locale }),
			question: perspective.question({}, { locale }),
			icon: perspective.icon,
			html: translated(withoutHydrationMarks(render(DRAWN[perspective.id], { props: { view } }).body)),
		})),
		narrationTemplate: narrationTemplateHtml(locale, 'document'),
		wholeReading: wholeReadingHtml({ targets: [GARDEN_PERSPECTIVES[0].id], mode: 'document', label: copy.title }),
		further: FURTHER.flatMap((path) => {
			const href = docHref(path);
			return href ? [{ title: served.get(path) ?? path, href }] : [];
		}),
	};
};
