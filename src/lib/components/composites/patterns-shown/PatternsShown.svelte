<script lang="ts">
/**
 * "Patterns shown here": the pattern records whose showcase evidence cites the current page,
 * each linking to the record in the Pattern Explorer. The list is derived server-side from the
 * registry (`patternsShownAt`), never hand-maintained; nothing renders for a page no record cites.
 * Maturity is printed as plain text beside each record: a showcase demonstrates, it never verifies.
 */
import { localizeHref } from '#lib/i18n/index.ts';
import * as m from '#lib/paraglide/messages.js';

interface ShownPattern {
	id: string;
	title: string;
	kind: string;
	maturity: string;
}

let { patterns = [] }: { patterns?: ShownPattern[] } = $props();
</script>

{#if patterns.length > 0}
	<aside class="patterns-shown" aria-labelledby="patterns-shown-heading">
		<h2 id="patterns-shown-heading">{m.showcase_patterns_heading()}</h2>
		<p class="note">{m.showcase_patterns_note()}</p>
		<ul>
			{#each patterns as pattern (pattern.id)}
				<li>
					<a
						href={localizeHref(`/docs/pattern-library/explorer?id=${encodeURIComponent(pattern.id)}`)}
						title={m.showcase_patterns_explore()}>{pattern.title}</a
					>
					<span class="meta">{pattern.kind} · maturity {pattern.maturity}</span>
				</li>
			{/each}
		</ul>
	</aside>
{/if}

<style>
	.patterns-shown {
		max-width: 72rem;
		margin: var(--spacing-7) auto var(--spacing-6);
		padding: var(--spacing-4) var(--spacing-5);
		border-top: 1px solid var(--color-border);
	}

	h2 {
		font-size: var(--text-xs);
		font-weight: 600;
		text-transform: uppercase;
		letter-spacing: 0.08em;
		color: var(--color-muted);
		margin: 0 0 var(--spacing-1);
	}

	.note {
		font-size: var(--text-sm);
		color: var(--color-muted);
		margin: 0 0 var(--spacing-3);
	}

	ul {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-wrap: wrap;
		gap: var(--spacing-2) var(--spacing-5);
	}

	li {
		display: flex;
		flex-direction: column;
	}

	a {
		font-weight: 600;
		color: var(--color-primary);
	}

	.meta {
		font-size: var(--text-xs);
		color: var(--color-muted);
	}
</style>
