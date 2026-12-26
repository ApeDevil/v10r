<script lang="ts">
import { BRAND_NAME } from '#lib/branding.ts';
import { ErrorDisplay, errorHeading } from '#lib/components/composites/index.ts';
import { page } from '$app/state';
</script>

<svelte:head>
	<title>{errorHeading(page.status)} - {BRAND_NAME}</title>
</svelte:head>

<ErrorDisplay
	status={page.status}
	message={page.error?.message}
	errorId={page.error?.errorId}
/>
