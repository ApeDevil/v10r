<script lang="ts">
import { BRAND_NAME } from '#lib/branding.ts';
import { ErrorDisplay, errorHeading } from '#lib/components/composites/index.ts';
import { Button } from '#lib/components/primitives/index.ts';
import { localizeHref } from '#lib/i18n/index.ts';
import * as m from '#lib/paraglide/messages.js';
import { goto } from '$app/navigation';
import { page } from '$app/state';
</script>

<svelte:head>
	<title>{errorHeading(page.status)} - {BRAND_NAME}</title>
</svelte:head>

<ErrorDisplay
	status={page.status}
	message={page.error?.message}
	errorId={page.error?.errorId}
>
	{#snippet actions()}
		{#if page.status >= 500}
			<Button variant="default" onclick={() => location.reload()}>{m.auth_error_try_again()}</Button>
			<Button variant="outline" onclick={() => goto(localizeHref('/auth/login'))}>{m.auth_back_to_sign_in()}</Button>
		{:else}
			<Button variant="default" onclick={() => goto(localizeHref('/auth/login'))}>{m.auth_back_to_sign_in()}</Button>
			<Button variant="outline" onclick={() => goto(localizeHref('/'))}>{m.auth_error_go_home()}</Button>
		{/if}
	{/snippet}
</ErrorDisplay>
