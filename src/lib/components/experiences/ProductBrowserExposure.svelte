<script lang="ts">
/**
 * The product browser's exposure (E6): the generic `ExperienceExposure` with the browser's own
 * structured data (the hierarchy as a breadcrumb, the kinds on show as an item list) and its
 * navigation as the site tools' way to move the page.
 */
import { PRODUCT_BROWSER_EXPERIENCE, type ProductBrowserState } from '#lib/experiences/product-browser-experience.ts';
import { productBrowserStructuredData } from '#lib/experiences/product-browser-structured-data.ts';
import { localizeHref } from '#lib/i18n/index.ts';
import { goto } from '$app/navigation';
import { page } from '$app/state';
import ExperienceExposure from './ExperienceExposure.svelte';

interface Props {
	/** The class the page shows; `''` at the entry. */
	classId: string;
}

let { classId }: Props = $props();

const shown = $derived<ProductBrowserState>({ classId });
const snapshot = $derived(PRODUCT_BROWSER_EXPERIENCE.snapshot(shown));
const structuredData = $derived(productBrowserStructuredData(snapshot, page.url.origin, localizeHref));
const stateHref = $derived(
	`/api/experiences/product-browser/state${classId === '' ? '' : `?class=${encodeURIComponent(classId)}`}`,
);

async function go(next: ProductBrowserState) {
	await goto(localizeHref(PRODUCT_BROWSER_EXPERIENCE.snapshot(next).path), { reset: false });
}
</script>

<ExperienceExposure contract={PRODUCT_BROWSER_EXPERIENCE} {shown} {go} {structuredData} {stateHref} />
