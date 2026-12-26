<script lang="ts">
import type { Snippet } from 'svelte';
import { BRAND_NAME } from '#lib/branding.ts';
import { Button } from '#lib/components/primitives/index.ts';
import { feedbackFormHref } from '#lib/feedback/source.ts';
import { deLocalizeHref, localizeHref } from '#lib/i18n/index.ts';
import * as m from '#lib/paraglide/messages.js';
import { goto } from '$app/navigation';
import { page } from '$app/state';

interface Props {
	status: number;
	title?: string;
	message?: string;
	errorId?: string;
	actions?: Snippet;
	children?: Snippet;
}

let { status, title, message, errorId, actions, children }: Props = $props();

const icon = $derived.by(() => {
	if (status === 404) return 'i-lucide-compass';
	if (status === 403) return 'i-lucide-shield-off';
	if (status >= 500) return 'i-lucide-server-crash';
	return 'i-lucide-triangle-alert';
});

const heading = $derived.by(() => {
	if (status === 404) return m.composites_error_display_404_heading();
	if (status === 403) return m.composites_error_display_403_heading();
	if (status >= 500) return m.composites_error_display_500_heading();
	return m.composites_error_display_default_heading();
});
const detail = $derived(status === 404 ? m.composites_error_display_404_message() : message);

const showMessage = $derived(detail && !detail.includes('\n') && detail.length < 200);

let copied = $state(false);

// Carry the failing page + errorId into the report: a default-consent visitor
// has no analytics session, so this query string is the only context /admin
// gets. The /feedback load re-validates every parameter server-side.
const feedbackHref = $derived(
	localizeHref(feedbackFormHref(deLocalizeHref(page.url.pathname), page.route.id, errorId)),
);

function copyErrorId() {
	if (errorId) {
		navigator.clipboard.writeText(errorId);
		copied = true;
		setTimeout(() => (copied = false), 2000);
	}
}
</script>

<svelte:head>
	<title>{title ?? heading} - {BRAND_NAME}</title>
</svelte:head>

<div class="error-display" role="alert">
	<code class="error-badge">{status}</code>

	<div class="error-icon" aria-hidden="true">
		<span class={icon}></span>
	</div>

	<h1 class="error-heading">{heading}</h1>

	{#if showMessage}
		<p class="error-message">{detail}</p>
	{/if}

	{#if errorId && status >= 500}
		<div class="error-id">
			<span class="error-id-label">{m.composites_error_display_id_label()}</span>
			<code class="error-id-value">{errorId}</code>
			<Button variant="ghost" size="icon" class="error-id-copy" onclick={copyErrorId} aria-label={m.composites_error_display_copy_id()}>
				<span class={copied ? 'i-lucide-check' : 'i-lucide-copy'}></span>
			</Button>
		</div>
	{/if}

	<div class="error-actions">
		{#if actions}
			{@render actions()}
		{:else if status >= 500}
			<Button variant="default" onclick={() => location.reload()}>{m.composites_error_display_try_again()}</Button>
			<Button variant="outline" onclick={() => goto(localizeHref('/'))}>{m.composites_error_display_go_home()}</Button>
		{:else}
			<Button variant="default" onclick={() => goto(localizeHref('/'))}>{m.composites_error_display_go_home()}</Button>
			<Button variant="outline" onclick={() => history.back()}>{m.composites_error_display_go_back()}</Button>
		{/if}
	</div>

	<!-- Feedback recovery — 5xx only. 404 is navigation-recovery state, not critique. -->
	{#if status >= 500}
		<p class="error-feedback">
			<span class="error-feedback-text">{m.errors_5xx_feedback_text()}</span>
			<a href={feedbackHref} class="error-feedback-link">
				<span class="i-lucide-message-square error-feedback-icon" aria-hidden="true"></span>
				<span>{m.errors_5xx_feedback_link()}</span>
			</a>
		</p>
	{/if}

	{#if children}
		<div class="error-extra">
			{@render children()}
		</div>
	{/if}
</div>

<style>
	.error-display {
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		text-align: center;
		min-height: calc(100vh - 4rem);
		padding: var(--spacing-8) var(--spacing-4);
		max-width: 32rem;
		margin: 0 auto;
	}

	.error-badge {
		font-size: var(--text-fluid-sm);
		font-family: ui-monospace, monospace;
		padding: var(--spacing-1) var(--spacing-3);
		border-radius: var(--radius-sm);
		background: var(--color-subtle);
		color: var(--color-muted);
		margin-bottom: var(--spacing-5);
	}

	.error-icon {
		font-size: var(--text-fluid-4xl);
		margin-bottom: var(--spacing-4);
		opacity: 0.5;
	}

	.error-icon span {
		display: inline-block;
	}

	.error-heading {
		font-size: var(--text-fluid-2xl);
		font-weight: 700;
		margin: 0 0 var(--spacing-2) 0;
		color: var(--color-fg);
	}

	.error-message {
		font-size: var(--text-fluid-sm);
		color: var(--color-muted);
		margin: 0 0 var(--spacing-4) 0;
		line-height: 1.6;
		max-width: 25rem;
	}

	.error-id {
		display: flex;
		align-items: center;
		gap: var(--spacing-2);
		margin-bottom: var(--spacing-6);
		font-size: var(--text-fluid-xs);
		color: var(--color-muted);
	}

	.error-id-value {
		font-family: ui-monospace, monospace;
		background: var(--color-subtle);
		padding: var(--spacing-1) var(--spacing-2);
		border-radius: var(--radius-sm);
		font-size: 0.75rem;
	}

	.error-id-copy {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 1.5rem;
		height: 1.5rem;
		border: none;
		background: none;
		color: var(--color-muted);
		cursor: pointer;
		border-radius: var(--radius-sm);
	}

	.error-id-copy:hover {
		color: var(--color-fg);
		background: var(--color-subtle);
	}

	.error-actions {
		display: flex;
		gap: var(--spacing-3);
		flex-wrap: wrap;
		justify-content: center;
	}

	.error-extra {
		margin-top: var(--spacing-7);
		width: 100%;
	}

	/* 5xx-only feedback recovery — structurally separated from the action group, lifted to fg so it survives the frustration moment. Not a Button; never reads as support. */
	.error-feedback {
		margin: var(--spacing-7) 0 0;
		font-size: var(--text-fluid-sm);
		color: var(--color-muted);
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: center;
		gap: var(--spacing-2);
	}

	.error-feedback-link {
		display: inline-flex;
		align-items: center;
		gap: var(--spacing-1);
		color: var(--color-fg);
		text-decoration: none;
		border-bottom: 1px solid var(--color-border);
		padding-bottom: 1px;
		transition: color var(--duration-fast) ease-out, border-color var(--duration-fast) ease-out;
	}

	.error-feedback-link:hover {
		color: var(--color-primary);
		border-bottom-color: var(--color-primary);
	}

	.error-feedback-link:focus-visible {
		outline: 2px solid var(--color-primary);
		outline-offset: 2px;
		border-radius: 2px;
	}

	.error-feedback-icon {
		font-size: 0.875rem;
	}

	@media (max-width: 640px) {
		.error-display {
			padding: var(--spacing-7) var(--spacing-4);
			min-height: calc(100vh - 3rem);
		}

		.error-icon {
			font-size: var(--text-fluid-3xl);
		}

		.error-heading {
			font-size: var(--text-fluid-xl);
		}

		.error-actions {
			flex-direction: column;
			width: 100%;
		}
	}
</style>
