<script lang="ts">
/**
 * What the product browser page offers agents besides its pixels, from the same experience
 * contract the experiences MCP serves (`#lib/experiences/`):
 *
 * - structured data (schema.org JSON-LD) and an `alternate` link to the state as JSON, for a
 *   reader that only fetches the page;
 * - WebMCP site tools, for an agent in the same browser tab — registered only where
 *   `document.modelContext` exists, loaded only then, withdrawn when the page leaves.
 *
 * It renders nothing visible: the browser itself stays as the Visual Standard defines it.
 */
import { untrack } from 'svelte';
import { detectModelContext } from '#lib/client-actions/model-context.ts';
import { addressOf, assistantHandoffLinks, handoffPrompt } from '#lib/experiences/experience-address.ts';
import { PRODUCT_BROWSER_EXPERIENCE, type ProductBrowserState } from '#lib/experiences/product-browser-experience.ts';
import {
	productBrowserStructuredData,
	structuredDataScript,
} from '#lib/experiences/product-browser-structured-data.ts';
import { localizeHref } from '#lib/i18n/index.ts';
import { goto } from '$app/navigation';
import { page } from '$app/state';

interface Props {
	/** The class the page shows; `''` at the entry. */
	classId: string;
}

let { classId }: Props = $props();

const snapshot = $derived(PRODUCT_BROWSER_EXPERIENCE.snapshot({ classId }));
const origin = $derived(page.url.origin);
const jsonLd = $derived(structuredDataScript(productBrowserStructuredData(snapshot, origin, localizeHref)));
const stateHref = $derived(
	`/api/experiences/product-browser/state${classId === '' ? '' : `?class=${encodeURIComponent(classId)}`}`,
);

/** The latest state, read by tools that outlive one navigation. */
let latest = { classId: '' };
$effect(() => {
	latest = { classId };
});

$effect(() => {
	if (!detectModelContext()) return;
	let dispose: (() => void) | undefined;
	let left = false;
	const siteOrigin = untrack(() => origin);
	import('#lib/experiences/experience-site-tools.ts').then(({ publishSiteTools }) => {
		if (left) return;
		const publication = publishSiteTools(PRODUCT_BROWSER_EXPERIENCE, {
			current: () => latest,
			async go(state: ProductBrowserState) {
				const snapshotPath = PRODUCT_BROWSER_EXPERIENCE.snapshot(state).path;
				await goto(localizeHref(snapshotPath), { reset: false });
			},
			addressOf: (state) => `${siteOrigin}${localizeHref(PRODUCT_BROWSER_EXPERIENCE.snapshot(state).path)}`,
			handoff(state) {
				const address = addressOf(state, siteOrigin);
				return {
					address,
					prompt: handoffPrompt(address),
					assistants: assistantHandoffLinks(address),
					mcp: {
						endpoint: `${siteOrigin}/api/mcp/experiences`,
						authentication: 'none',
						tool: 'open_product_browser',
						arguments: { address },
					},
				};
			},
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
	<link rel="alternate" type="application/json" href={stateHref} title="This product-browser state as JSON" />
	<!-- eslint-disable-next-line svelte/no-at-html-tags -- JSON-LD built from the bundled taxonomy, `<` escaped -->
	{@html jsonLd}
</svelte:head>
