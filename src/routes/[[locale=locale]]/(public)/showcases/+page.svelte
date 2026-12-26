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

const STARTERS = ['/showcases/3d', '/showcases/read-aloud', '/showcases/ui'];
const starters = showcases.filter(({ href }) => STARTERS.includes(href));

const sections = $derived(domainGroups.map((g) => ({ id: g.domain.id, label: g.domain.label(), icon: g.domain.icon })));
</script>
<PageContainer width="wide" class="pt-7">
	<PageHeader
		title={m.showcase_index_title()}
		description={m.showcase_index_description()}
		breadcrumbs={[
			{ label: m.nav_home(), href: '/' },
			{ label: m.showcase_breadcrumb_showcases() }
		]}
	/>

	<section class="starters" aria-labelledby="starters-title">
		<h2 id="starters-title" class="domain-title">{m.showcase_index_start_title()}</h2>
		<NavGrid>
			{#each starters as card (card.href)}
				<LinkCard href={card.href} plate={plateOf(card.href)} title={card.title()} description={card.description()} />
			{/each}
		</NavGrid>
	</section>

	<NavSection {sections} ariaLabel={m.showcase_index_jumpnav_aria()} />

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
	.starters {
		margin-bottom: var(--spacing-6);
	}

	.domains {
		display: flex;
		flex-direction: column;
		gap: var(--spacing-7);
		padding-block: var(--spacing-6);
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
