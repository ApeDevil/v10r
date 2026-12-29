<script lang="ts">
import { localizeHref } from '#lib/i18n/index.ts';
import * as m from '#lib/paraglide/messages.js';
import type { TribeNotice } from './tribe-conversation.state.svelte.ts';

let { notice }: { notice: TribeNotice | null } = $props();

const TEXT: Record<TribeNotice, () => string> = {
	age_restricted: m.tribe_drawer_age_restricted_title,
	signed_out: m.tribe_notice_signed_out,
	rate_limited: m.tribe_notice_rate_limited,
	no_longer_editable: m.tribe_notice_no_longer_editable,
	post_gone: m.tribe_notice_post_gone,
	outdated: m.tribe_notice_outdated,
	unavailable: m.tribe_notice_failed,
};
</script>

<div class="notice" class:shown={notice} role="alert">
	{#if notice}
		<p>
			{TEXT[notice]()}
			{#if notice === 'signed_out'}
				<a href={localizeHref('/auth/login')} target="_blank" rel="noopener">{m.tribe_notice_sign_in_new_tab()}</a>
			{/if}
		</p>
	{/if}
</div>

<style>
	.shown {
		position: sticky;
		top: 0;
		z-index: 1;
		padding: var(--spacing-3) var(--spacing-4);
		border: 1px solid var(--color-error);
		border-radius: var(--radius-md);
		background: var(--color-bg);
	}

	p {
		margin: 0;
		font-size: var(--text-fluid-sm);
		color: var(--color-error);
	}

	a {
		text-decoration: underline;
	}
</style>
