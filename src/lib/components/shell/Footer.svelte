<script lang="ts">
import { Button } from '#lib/components/primitives/button/index.ts';
import { LogoFooter } from '#lib/components/primitives/logo/index.ts';
import { localizeHref } from '#lib/i18n/index.ts';
import { blogNavItem } from '#lib/nav/index.ts';
import * as m from '#lib/paraglide/messages.js';
import { getConsent } from '#lib/state/consent.svelte.ts';

const currentYear = new Date().getFullYear();
const consent = getConsent();
</script>

<footer class="mt-auto py-8 px-4 border-t border-border bg-bg">
	<div class="max-w-[80rem] mx-auto flex flex-col gap-4 items-center text-center md:flex-row md:justify-between md:text-left">
		<div class="flex items-center gap-3">
			<LogoFooter />
			<p class="text-muted text-sm m-0">
				{m.footer_copyright({ year: String(currentYear) })}
			</p>
		</div>
		<nav class="flex gap-4 flex-wrap items-center justify-center md:justify-end">
			<a href={localizeHref(blogNavItem.href)} class="footer-link">{blogNavItem.label()}</a>
			<a href={localizeHref('/credits')} class="footer-link">{m.footer_credits()}</a>
			<!-- The label stays "Impressum" in every locale: § 5 DDG requires the page be
			     *leicht erkennbar*, and German case law has been unkind to creative labels.
			     The privacy policy is translated, so its label is too. -->
			<a href={localizeHref('/impressum')} class="footer-link">Impressum</a>
			<a href={localizeHref('/privacy')} class="footer-link">{m.footer_privacy_policy()}</a>
			<Button variant="link" size="inline" class="footer-action" onclick={() => consent.reopenBanner()}>{m.footer_cookie_preferences()}</Button>
			<span class="hidden md:inline-block w-px h-4 bg-border" aria-hidden="true"></span>
			<a
				href="https://github.com/ApeDevil/v10r"
				target="_blank"
				rel="noopener noreferrer"
				aria-label={m.footer_source_github_aria()}
				class="footer-link"
			>
				GitHub
			</a>
			<a
				href="https://gitlab.com/ApeDevil/v10r"
				target="_blank"
				rel="noopener noreferrer"
				aria-label={m.footer_source_gitlab_aria()}
				class="footer-link"
			>
				GitLab
			</a>
		</nav>
	</div>
</footer>

<style>
	.footer-link,
	footer :global(.footer-action.button-link) {
		color: var(--color-muted);
		font-size: var(--text-sm);
		font-weight: inherit;
		text-decoration: underline;
		text-decoration-thickness: 1px;
		text-underline-offset: 0.2em;
		transition: color var(--duration-fast);
	}

	.footer-link:hover,
	footer :global(.footer-action.button-link:hover) {
		color: var(--color-primary);
	}

	@media (max-width: 767.98px) {
		footer {
			padding-bottom: var(--fab-reserve-bottom);
		}
		.footer-link,
		footer :global(.footer-action.button-link) {
			display: inline-flex;
			align-items: center;
			min-height: 2.75rem;
		}
	}

	.footer-link:focus-visible {
		outline: 2px solid var(--color-primary);
		outline-offset: 2px;
		border-radius: var(--radius-sm);
	}
</style>
