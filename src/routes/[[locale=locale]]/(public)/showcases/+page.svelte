<script lang="ts">
import {
	BackLink,
	Breadcrumbs,
	createScrollSpy,
	NavGrid,
	PageHeader,
	StationRow,
} from '#lib/components/composites/index.ts';
import { LinkCard } from '#lib/components/index.ts';
import { PageContainer } from '#lib/components/layout/index.ts';
import * as m from '#lib/paraglide/messages.js';
import { groupByDomain } from '#lib/showcases/catalog/directory.ts';
import { showcases } from '#lib/showcases/catalog/registry.ts';
import plates from './showcase-plates.svg?no-inline';

const plateOf = (href: string) => `${plates}#${href.slice('/showcases/'.length)}`;

const domainGroups = groupByDomain(showcases);

const domains = domainGroups.map(({ domain }) => ({
	href: `#${domain.id}`,
	label: domain.label(),
	icon: domain.icon,
}));
const PAGE_TOP = 'showcases-top';
const spy = createScrollSpy(() => [PAGE_TOP, ...domainGroups.map(({ domain }) => domain.id)]);
const current = $derived(spy.current === PAGE_TOP ? domains[0].href : `#${spy.current}`);
</script>
<PageContainer width="wide" class="pt-7">
	<Breadcrumbs breadcrumbs={[{ label: m.nav_home(), href: '/' }, { label: m.showcase_breadcrumb_showcases() }]} />
	<StationRow stations={domains} {current} label={m.showcase_index_jumpnav_aria()} sticky />

	<div class="below-tabs" id={PAGE_TOP}>
		<PageHeader title={m.showcase_index_title()} description={m.showcase_index_description()} />
	</div>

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
	.below-tabs {
		--page-header-rise: 0px;
	}

	.domains {
		display: flex;
		flex-direction: column;
		gap: var(--spacing-7);
		padding-bottom: var(--spacing-6);
	}

	/* Anchor jumps must clear the sticky row of domains. */
	.domain-section {
		scroll-margin-top: 7rem;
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
