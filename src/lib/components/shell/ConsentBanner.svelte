<script lang="ts">
import { Button } from '#lib/components/primitives/button/index.ts';
import { Switch } from '#lib/components/primitives/switch/index.ts';
import * as m from '#lib/paraglide/messages.js';
import { type ConsentTier, getConsent } from '#lib/state/consent.svelte.ts';
import { browser } from '$app/env';

const consent = getConsent();

let showCustomize = $state(false);
let analyticsOn = $state(false);

function accept(tier: ConsentTier) {
	consent.setTier(tier);
	consent.closeBanner();
	showCustomize = false;
	persistToServer(tier);
}

function saveCustom() {
	accept(analyticsOn ? 'analytics' : 'necessary');
}

/** Fire-and-forget POST to record consent event server-side */
function persistToServer(tier: ConsentTier) {
	const body = new FormData();
	body.set('tier', tier);
	fetch('/api/consent?/set', {
		method: 'POST',
		body,
		headers: { 'x-requested-with': 'fetch' },
	}).catch(() => {
		// Best-effort audit trail — don't block the user
	});
}

const visible = $derived(browser && (consent.needsBanner || consent.bannerOpen));
</script>

{#if visible}
	<div
		class="consent-banner"
		role="dialog"
		aria-label={m.consent_banner_aria()}
		aria-modal="false"
	>
		<div class="consent-inner">
			<div class="consent-body">
				<span class="consent-icon i-lucide-cookie" aria-hidden="true"></span>
				<div class="consent-text">
					<p class="consent-headline">{m.consent_banner_headline()}</p>
					<p class="consent-blurb">{m.consent_banner_blurb()}</p>
				</div>

				<!-- Reject is the same size, weight and prominence as accept. EDPB
				     Guidelines 05/2020: withdrawing must be as easy as granting. -->
				<div class="consent-actions">
					<Button variant="outline" size="md" onclick={() => accept('necessary')}>
						{m.consent_banner_reject()}
					</Button>
					<Button variant="primary" size="md" onclick={() => accept('analytics')}>
						{m.consent_banner_accept()}
					</Button>
				</div>
			</div>

			<div class="consent-meta">
				<Button
					variant="link"
					size="inline"
					type="button"
					class="customize-toggle"
					aria-expanded={showCustomize}
					onclick={() => (showCustomize = !showCustomize)}
				>
					{showCustomize ? m.consent_banner_hide_options() : m.consent_banner_customize()}
				</Button>
				<span class="meta-sep" aria-hidden="true">·</span>
				<a class="meta-link" href="/showcases/privacy/cookies">{m.consent_banner_learn_more()}</a>
			</div>

			{#if showCustomize}
				<div class="customize-panel">
					<div class="customize-row">
						<Switch disabled checked={true} label={m.consent_tier_necessary()} size="sm" />
						<span class="customize-desc">{m.consent_tier_necessary_desc()}</span>
					</div>
					<div class="customize-row">
						<Switch bind:checked={analyticsOn} label={m.consent_tier_analytics()} size="sm" />
						<span class="customize-desc">{m.consent_tier_analytics_desc()}</span>
					</div>
					<Button variant="outline" size="sm" onclick={saveCustom}>
						{m.consent_banner_save()}
					</Button>
				</div>
			{/if}
		</div>
	</div>
{/if}

<style>
	.consent-banner {
		position: fixed;
		bottom: 0;
		left: 0;
		right: 0;
		z-index: var(--z-toast);
		/* A modal dialog makes the page inert to the pointer; the banner floats above any dialog
		   and must stay answerable while one is open. */
		pointer-events: auto;
		/* Never taller than the viewport (short landscape + expanded customize panel),
		   and the action row must clear the iOS home indicator. */
		max-height: 100dvh;
		overflow-y: auto;
		padding-bottom: var(--safe-bottom);
		/* Inverted theme: flip against the page so the banner pops. The remapped tokens
		   cascade into the child Button/Switch primitives, keeping them legible. Primary
		   (icon + Accept-all) is intentionally left as the page accent. */
		background: var(--surface-inverse);
		--color-fg: var(--fg-inverse);
		--color-muted: var(--muted-inverse);
		--color-border: var(--border-inverse);
		backdrop-filter: blur(8px);
		-webkit-backdrop-filter: blur(8px);
		border-top: 1px solid var(--color-border);
		animation: consent-slide-in var(--duration-normal) var(--ease-out) both;
	}

	@keyframes consent-slide-in {
		from {
			opacity: 0;
			transform: translateY(8px);
		}
		to {
			opacity: 1;
			transform: translateY(0);
		}
	}

	.consent-inner {
		max-width: 80rem;
		margin: 0 auto;
		padding: var(--spacing-4) var(--spacing-6);
	}

	.consent-body {
		display: flex;
		align-items: center;
		gap: var(--spacing-5);
		flex-wrap: wrap;
	}

	.consent-icon {
		flex-shrink: 0;
		width: 1.75rem;
		height: 1.75rem;
		color: var(--color-primary);
	}

	.consent-text {
		flex: 1;
		min-width: 200px;
		display: flex;
		flex-direction: column;
		gap: var(--spacing-1);
	}

	.consent-headline {
		margin: 0;
		font-size: var(--text-fluid-base);
		font-weight: 600;
		color: var(--color-fg);
	}

	.consent-blurb {
		margin: 0;
		font-size: var(--text-fluid-sm);
		color: var(--color-muted);
	}

	.consent-actions {
		display: flex;
		align-items: center;
		gap: var(--spacing-3);
		flex-wrap: wrap;
	}

	.consent-meta {
		display: flex;
		align-items: center;
		gap: var(--spacing-2);
		margin-top: var(--spacing-2);
		font-size: var(--text-fluid-xs);
	}

	/* Underlined and muted like its sibling "learn more" link. */
	.consent-meta :global(.customize-toggle.button-link) {
		font: inherit;
		font-size: var(--text-fluid-xs);
		color: var(--color-muted);
		text-decoration: underline;
	}

	.consent-meta :global(.customize-toggle.button-link:hover),
	.consent-meta :global(.customize-toggle.button-link:focus-visible) {
		color: var(--color-fg);
	}

	.meta-sep {
		color: var(--color-muted);
		opacity: 0.5;
	}

	.meta-link {
		color: var(--color-muted);
		text-decoration: underline;
	}

	.meta-link:hover,
	.meta-link:focus-visible {
		color: var(--color-fg);
	}

	.customize-panel {
		display: flex;
		flex-direction: column;
		gap: var(--spacing-3);
		margin-top: var(--spacing-4);
		padding-top: var(--spacing-4);
		border-top: 1px solid var(--color-border);
	}

	.customize-row {
		display: flex;
		align-items: center;
		gap: var(--spacing-3);
	}

	.customize-desc {
		font-size: var(--text-fluid-xs);
		color: var(--color-muted);
	}

	@media (max-width: 640px) {
		.consent-body {
			flex-direction: column;
			align-items: stretch;
		}

		.consent-actions {
			flex-direction: column;
		}

		.consent-actions :global(button) {
			width: 100%;
		}
	}
</style>
