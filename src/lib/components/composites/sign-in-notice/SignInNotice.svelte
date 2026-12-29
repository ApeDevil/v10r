<script lang="ts">
import { Button } from '#lib/components/primitives/index.ts';
import { localizeHref } from '#lib/i18n/index.ts';
import * as m from '#lib/paraglide/messages.js';
import { page } from '$app/state';

interface Props {
	body?: string;
	action?: string;
}

let { body = m.composites_sign_in_notice_body(), action = m.composites_sign_in_notice_action() }: Props = $props();

function returnHere(event: MouseEvent) {
	if (event.currentTarget instanceof HTMLAnchorElement)
		event.currentTarget.search = `?returnTo=${encodeURIComponent(page.url.pathname)}`;
}
</script>

<div class="sign-in-notice">
	<p>{body}</p>
	<Button href={localizeHref('/auth/login')} onclick={returnHere} size="sm" icon="i-lucide-log-in">
		{action}
	</Button>
</div>

<style>
	.sign-in-notice {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: var(--spacing-3) var(--spacing-5);
		padding: var(--spacing-4) var(--spacing-5);
		border: 1px solid var(--color-border);
		border-radius: var(--radius-lg);
		background: var(--color-subtle);
	}

	p {
		flex: 1 1 18rem;
		margin: 0;
		font-size: var(--text-fluid-sm);
		line-height: 1.5;
	}
</style>
