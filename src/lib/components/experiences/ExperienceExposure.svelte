<script lang="ts" generics="S">
/**
 * What a portable experience's page offers besides its pixels, decided by the experimental round
 * the page renders under (`#lib/experiences/experiment-rounds.ts`):
 *
 * - discovery hints: schema.org JSON-LD and an `alternate` link to the state as JSON, for a
 *   reader that only fetches the page;
 * - WebMCP site tools, for an agent in the same browser tab — registered only where the round
 *   allows them and `document.modelContext` exists, loaded only then, withdrawn when the page
 *   leaves;
 * - while a round is pinned, a visible line saying so, so a tester always knows the condition.
 *
 * It renders nothing else: each experience keeps its own look.
 */
import { untrack } from 'svelte';
import { detectModelContext } from '#lib/client-actions/model-context.ts';
import { Badge } from '#lib/components/primitives/index.ts';
import { addressOf, assistantHandoffLinks, handoffPrompt } from '#lib/experiences/experience-address.ts';
import type { ExperienceContract } from '#lib/experiences/experience-contract.ts';
import { structuredDataScript } from '#lib/experiences/experience-structured-data.ts';
import {
	DEFAULT_ROUND,
	type ExperimentSetting,
	ROUND_CONFIGURATIONS,
	ROUND_PARAM,
} from '#lib/experiences/experiment-rounds.ts';
import { localizeHref } from '#lib/i18n/index.ts';
import * as m from '#lib/paraglide/messages.js';
import { page } from '$app/state';

interface Props {
	contract: ExperienceContract<S, unknown>;
	/** The state the page shows. */
	shown: S;
	/** Move the page to a state the way a person's input would; resolves once it is shown. */
	go: (next: S) => Promise<void>;
	/** schema.org data for this state, when the round shows discovery hints. */
	structuredData?: unknown;
	/** The state as JSON (`/api/experiences/<id>/state…`). */
	stateHref: string;
	/** What the page found out about its environment, attached to every site-tool answer. */
	runtime?: () => Record<string, unknown>;
	/**
	 * False when the page offers a declarative WebMCP tool instead: the two kinds are tested apart,
	 * and Chromium refuses a page that registers one tool name twice.
	 */
	imperative?: boolean;
}

let { contract, shown, go, structuredData, stateHref, runtime, imperative = true }: Props = $props();

const experiment = $derived(
	(page.data as { experiment?: ExperimentSetting }).experiment ?? {
		round: DEFAULT_ROUND,
		pinned: false,
		surface: true,
	},
);
const configuration = $derived(ROUND_CONFIGURATIONS[experiment.round]);
/** Unpins: an address pin by dropping `?round=`, a session pin through the round endpoint. */
const clearHref = $derived.by(() => {
	const unpinned = new URL(page.url.href);
	unpinned.searchParams.delete(ROUND_PARAM);
	const here = unpinned.pathname + unpinned.search;
	return experiment.pinnedBy === 'address' ? here : `/api/experiences/round/clear?return=${encodeURIComponent(here)}`;
});
const jsonLd = $derived(structuredData === undefined ? '' : structuredDataScript(structuredData));

/** The latest state, read by tools that outlive one navigation. */
let latest: { value: S } = { value: untrack(() => shown) };
$effect(() => {
	latest = { value: shown };
});

$effect(() => {
	if (!configuration.siteTools || !imperative || !detectModelContext()) return;
	let dispose: (() => void) | undefined;
	let left = false;
	const origin = untrack(() => page.url.origin);
	const namesMcp = untrack(() => configuration.handoffNamesMcp);
	const experience = untrack(() => contract);
	import('#lib/experiences/experience-site-tools.ts').then(({ publishSiteTools }) => {
		if (left) return;
		const publication = publishSiteTools(experience, {
			current: () => latest.value,
			go: (next) => go(next),
			addressOf: (value) => addressOf(experience, value, origin),
			handoff(value) {
				const address = addressOf(experience, value, origin);
				const prompt = handoffPrompt(experience, address);
				return {
					address,
					prompt,
					assistants: assistantHandoffLinks(prompt),
					...(namesMcp
						? {
								mcp: {
									endpoint: `${origin}/api/mcp/experiences`,
									authentication: 'none',
									tool: experience.id === 'product-browser' ? 'open_product_browser' : 'open_experience',
									arguments: { address },
								},
							}
						: {}),
				};
			},
			...(runtime ? { runtime } : {}),
		});
		dispose = publication.dispose;
	});
	return () => {
		left = true;
		dispose?.();
	};
});
</script>

<svelte:head>
	{#if configuration.discoveryHints}
		<link rel="alternate" type="application/json" href={stateHref} title={m.showcase_experiences_state_link_title()} />
		{#if jsonLd}
			<!-- eslint-disable-next-line svelte/no-at-html-tags -- JSON-LD built from the experience contract, `<` escaped -->
			{@html jsonLd}
		{/if}
	{/if}
</svelte:head>

{#if experiment.pinned || !experiment.surface}
	<p class="round-notice" data-testid="experiment-round" data-round={experiment.round}>
		<Badge variant="warning">{configuration.code}</Badge>
		<span>
			{experiment.surface
				? m.showcase_experiences_round_pinned({ title: configuration.title })
				: m.showcase_experiences_surface_off()}
		</span>
		{#if experiment.pinned}
			<a href={clearHref} data-sveltekit-reload>{m.showcase_experiences_round_clear()}</a>
		{/if}
		<a href={localizeHref('/showcases/experiences')}>{m.showcase_experiences_lab_link()}</a>
	</p>
{/if}

<style>
	.round-notice {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.5rem;
		margin: 0.5rem auto;
		max-width: var(--page-max-width, 80rem);
		padding: 0.4rem 1rem;
		font-size: var(--text-fluid-sm, 0.875rem);
		color: var(--color-muted);
	}

	.round-notice a {
		color: var(--color-primary);
	}
</style>
