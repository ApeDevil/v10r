<script lang="ts">
import { BackLink, NavGrid, NavSection, PageHeader } from '#lib/components/composites/index.ts';
import { LinkCard } from '#lib/components/index.ts';
import { PageContainer } from '#lib/components/layout/index.ts';
import * as m from '#lib/paraglide/messages.js';
import { groupByDomain } from '#lib/showcases/catalog/directory.ts';
import { showcases } from '#lib/showcases/catalog/registry.ts';
import plates from './showcase-plates.svg?no-inline';

const plateOf = (href: string) => `${plates}#${href.slice('/showcases/'.length)}`;

const domainGroups = groupByDomain(showcases);

const sections = domainGroups.map(({ domain: { id, label, icon } }) => ({ id, label: label(), icon }));
</script>
<PageContainer width="wide" class="pt-7">
	<PageHeader
		title={m.showcase_index_title()}
		description={m.showcase_index_description()}
		breadcrumbs={[{ label: m.nav_home(), href: '/' }, { label: m.showcase_breadcrumb_showcases() }]}
	/>

	<NavSection {sections} ariaLabel={m.showcase_index_jumpnav_aria()} --section-nav-gap="var(--spacing-5)" />

	<div class="domains">
		{#each domainGroups as group}
			<section class="domain-section" id={group.domain.id}>
				<h2 class="domain-title">{group.domain.label()}</h2>
				<div class="domain-grid" style:--n={group.cards.length}>
					<NavGrid>
						{#each group.cards as card}
							<LinkCard
								href={card.href}
								plate={plateOf(card.href)}
								title={card.title()}
								description={card.description()}
								sublinks={card.sublinks?.map((s) => ({ label: s.label(), href: s.href, needsAccount: s.needsAccount }))}
							/>
						{/each}
					</NavGrid>
				</div>
			</section>
		{/each}
	</div>

	<BackLink href="/" label={m.nav_home()} />
</PageContainer>

<style>
	.domains {
		display: flex;
		flex-direction: column;
		gap: var(--spacing-7);
		padding-bottom: var(--spacing-6);
	}

	/* Anchor jumps must clear the sticky NavSection chip bar. */
	.domain-section {
		scroll-margin-top: 5rem;
	}

	.domain-title {
		font-size: var(--text-h2);
		font-weight: 600;
		color: var(--color-fg);
		margin: 0 0 var(--spacing-4);
	}

	/* Cap small groups so 1fr tracks don't balloon cards past the flat-grid width
	   (1.5rem = NavGrid's --spacing-6 gap). No-op for groups wide enough to wrap. */
	.domain-grid {
		max-width: min(100%, calc(var(--n) * 280px + (var(--n) - 1) * 1.5rem));
	}
</style>
