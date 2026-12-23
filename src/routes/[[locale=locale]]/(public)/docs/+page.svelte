<script lang="ts">
import { BackLink, PageHeader } from '#lib/components/composites/index.ts';
import { LinkCard } from '#lib/components/index.ts';
import { PageContainer } from '#lib/components/layout/index.ts';
import { DOCS_SECTIONS } from '#lib/docs/sections.ts';
import * as m from '#lib/paraglide/messages.js';
import plates from './docs-plates.svg?no-inline';

const questions: Record<string, () => string> = {
	'pattern-library': m.docs_map_pattern_library,
	foundation: m.docs_map_foundation,
	stack: m.docs_map_stack,
	blueprint: m.docs_map_blueprint,
};

const areas = DOCS_SECTIONS.map((section) => ({ ...section, id: section.href.slice('/docs/'.length) }));
</script>
<PageContainer width="wide" class="pt-7">
	<PageHeader
		title={m.docs_index_title()}
		description={m.docs_index_description()}
		breadcrumbs={[{ label: m.nav_home(), href: '/' }, { label: m.nav_docs() }]}
	/>

	<div class="docs-map">
		<p class="docs-map-guide">{m.docs_map_guide()}</p>
		<nav class="docs-nav">
			{#each areas as area (area.id)}
				<div class="docs-area" data-area={area.id}>
					<p class="docs-question">{questions[area.id]()}</p>
					<LinkCard
						href={area.href}
						plate={`${plates}#${area.id}`}
						title={area.title()}
						description={area.description()}
						class="docs-card"
					/>
				</div>
			{/each}
		</nav>
	</div>

	<BackLink href="/" label={m.nav_home()} />
</PageContainer>

<style>
	.docs-map {
		container-type: inline-size;
		margin-bottom: var(--spacing-7);
	}

	.docs-map-guide {
		color: var(--color-muted);
		max-width: 65ch;
		margin: 0 0 var(--spacing-5);
	}

	.docs-nav {
		display: grid;
		gap: var(--spacing-5);
	}

	.docs-area {
		position: relative;
		display: flex;
		flex-direction: column;
	}

	.docs-area > :global(.docs-card) {
		flex: 1;
	}

	.docs-question {
		margin: 0 0 var(--spacing-2);
		font-weight: 600;
		color: var(--color-primary);
	}

	@container (min-width: 46rem) {
		.docs-nav {
			--gap: var(--spacing-7);
			grid-template-columns: repeat(3, 1fr);
			gap: calc(var(--gap) * 1.5) var(--gap);
		}

		.docs-area[data-area='pattern-library'] {
			grid-column: 2;
		}

		.docs-area[data-area='foundation'] {
			grid-column: 1;
		}

		.docs-area::before,
		.docs-area::after {
			position: absolute;
			pointer-events: none;
		}

		.docs-area:not([data-area='pattern-library'])::before {
			content: '';
			top: calc(var(--gap) * -0.75);
			left: 50%;
			height: calc(var(--gap) * 0.75 - var(--spacing-1));
			border-left: 2px solid var(--color-border);
		}

		.docs-area[data-area='pattern-library']::after {
			content: '';
			bottom: calc(var(--gap) * -0.75);
			left: calc(-50% - var(--gap));
			right: calc(-50% - var(--gap));
			height: calc(var(--gap) * 0.75);
			border-bottom: 2px solid var(--color-border);
			background: linear-gradient(var(--color-border), var(--color-border)) center / 2px 100% no-repeat;
		}

		.docs-area:is([data-area='foundation'], [data-area='stack'])::after {
			content: '→';
			top: 50%;
			left: 100%;
			width: var(--gap);
			text-align: center;
			font-size: var(--text-h3);
			line-height: 1;
			color: var(--color-primary);
		}
	}
</style>
