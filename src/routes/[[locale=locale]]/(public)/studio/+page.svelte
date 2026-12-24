<script lang="ts">
import { BackLink, PageHeader } from '#lib/components/composites/index.ts';
import { PageContainer } from '#lib/components/layout/index.ts';
import { localizeHref } from '#lib/i18n/index.ts';
import * as m from '#lib/paraglide/messages.js';
import { studioAreaHref, studioAreas, studioModeHref } from '#lib/studio/catalog.ts';
import { studioAreaDescriptions, studioModeDescriptions } from '#lib/studio/descriptions.ts';
import plates from './studio-plates.svg?no-inline';
</script>

<PageContainer width="wide" class="pt-7">
	<PageHeader
		title={m.studio_index_title()}
		description={m.studio_index_description()}
		breadcrumbs={[{ label: m.nav_home(), href: '/' }, { label: m.nav_studio() }]}
	/>

	<section class="areas" aria-label={m.studio_index_areas_aria()}>
		{#each studioAreas as area (area.id)}
			<article class="workspace">
				<header>
					<h2><a class="focus-ring" href={localizeHref(studioAreaHref(area))}>{area.title()}</a></h2>
					<p>{studioAreaDescriptions[area.id]()}</p>
				</header>
				<ul class="modes">
					{#each area.modes as mode (mode.slug)}
						<li>
							<a class="mode focus-ring" href={localizeHref(studioModeHref(area, mode))}>
								<svg viewBox="0 0 200 88" aria-hidden="true"><use href={`${plates}#${mode.slug}`} /></svg>
								<h3>{mode.label()}</h3>
								<p>{studioModeDescriptions[mode.slug]()}</p>
							</a>
						</li>
					{/each}
				</ul>
			</article>
		{/each}
	</section>

	<BackLink href="/" label={m.nav_home()} />
</PageContainer>

<style>
	.areas {
		display: grid;
		gap: var(--spacing-6);
		padding-block: var(--spacing-6);
	}

	.workspace {
		container-type: inline-size;
		border: 1px solid var(--color-border);
		border-radius: var(--radius-card);
		background: var(--surface-1);
		overflow: hidden;
	}

	header {
		padding: var(--spacing-5);
	}

	h2 {
		font-size: var(--text-h2);
		font-weight: 600;
		margin: 0 0 var(--spacing-2);
	}

	h2 a {
		color: var(--color-fg);
	}

	h3 {
		font-size: var(--text-h3);
		font-weight: 600;
		margin: 0;
	}

	p {
		color: var(--color-muted);
		max-width: 65ch;
		margin: 0;
	}

	.modes {
		display: grid;
		list-style: none;
		margin: 0;
		padding: 0;
	}

	.modes li {
		border-top: 1px solid var(--color-border);
	}

	.mode {
		display: grid;
		gap: var(--spacing-2);
		align-content: start;
		height: 100%;
		padding: var(--spacing-5);
		color: var(--color-fg);
		text-decoration: none;
		outline-offset: -2px;
		transition: background-color var(--duration-fast);
	}

	.mode:hover {
		background: color-mix(in srgb, var(--color-primary) 8%, transparent);
	}

	.mode:hover h3 {
		text-decoration: underline;
	}

	.mode svg {
		width: 100%;
		height: auto;
		aspect-ratio: 200 / 88;
	}

	@container (min-width: 44rem) {
		.modes {
			grid-template-columns: repeat(3, 1fr);
		}

		.modes li + li {
			border-left: 1px solid var(--color-border);
		}
	}
</style>
