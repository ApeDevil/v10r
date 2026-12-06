import { error } from '@sveltejs/kit';
import type { AmplificationExampleId } from '#lib/ced/amplification.ts';
import prices from '#lib/ced/prices.json' with { type: 'json' };
import { CED_SECTIONS } from '#lib/ced/sections.ts';
import type { DocEntry } from '#lib/docs/types.ts';
import { formatNumber } from '#lib/i18n/formatting.ts';
import { DAILY_TOKEN_CAP, OUTAGE_INSTANCE_TOKEN_CAP, SITE_DAILY_TOKEN_CAP } from '#lib/server/ai/config.ts';
import { costDiscipline } from '#lib/server/docs/cost-discipline.ts';
import { getManifest } from '#lib/server/docs/loader.ts';
import { DYNAMIC_RENDER_BUDGET, RENDER_BUDGET } from '#lib/server/http/render-budget.ts';
import { principleView } from '#lib/server/patterns/index.ts';
import { cedCopy } from './page-copy.ts';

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

/**
 * What bounds each amplification example in this repository: the principle's references that
 * describe the bound, and the resource-consumption contract that holds it, named by a word of its
 * "where" cell in the canonical page's contract table; null where no gate holds it, which the page
 * says. The build stops when a record is no longer a reference or a contract is no longer in the table.
 */
const AMPLIFICATION_BACKING: Record<AmplificationExampleId, { records: string[]; contract: string | null }> = {
	'fan-out': { records: ['query-budget'], contract: null },
	'address-space': { records: ['bounded-address-space', 'static-delivery'], contract: 'CRAWLABLE_QUERY' },
	retries: { records: ['resilience-policy'], contract: null },
	'scale-out': { records: ['rate-limiting', 'static-delivery'], contract: 'RENDER_BUDGET' },
	quota: { records: ['rate-limiting', 'hierarchical-cache'], contract: 'createLimiter' },
};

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

	return {
		title: 'Cost-Efficient Design',
		copy,
		sections: CED_SECTIONS.map((section) => ({ id: section.id, title: section.title({}, { locale }) })),
		discipline,
		principle,
		labRecords: referenced(LAB_RECORD_IDS),
		// The lab's dated price list travels in the file's data, not in its script.
		prices,
		amplification,
		/** The per-instance limit the scale-out example starts from: the declared render budget. */
		instanceLimit: RENDER_BUDGET.renders,
		/** Declared and enforced by the application; shown beside the examples, which enforce nothing. */
		limits: [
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
		],
	};
};
