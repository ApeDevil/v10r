<script lang="ts">
type PerspectiveTab = { id: string; title: string; question: string; icon: string };

let { perspectives, current, label }: { perspectives: readonly PerspectiveTab[]; current: string; label: string } =
	$props();

const NUMERALS = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII'];
</script>

<nav class="perspective-tabs" aria-label={label}>
	{#each perspectives as perspective, index (perspective.id)}
		<a
			href="#{perspective.id}"
			title={perspective.question}
			data-for={perspective.id}
			aria-current={perspective.id === current ? 'true' : undefined}
		>
			<span class="numeral" aria-hidden="true">{NUMERALS[index]}</span>
			<span class="{perspective.icon} icon" aria-hidden="true"></span>
			<span class="name">{perspective.title}</span>
		</a>
	{/each}
</nav>

<style>
	.perspective-tabs {
		position: sticky;
		top: 0;
		z-index: 2;
		display: flex;
		max-width: 100%;
		overflow-x: auto;
		scrollbar-width: none;
		border: 1px solid var(--color-fg);
		border-radius: var(--radius-control);
		background:
			linear-gradient(to right, var(--color-bg) 30%, transparent) left / 2.5rem 100% no-repeat local,
			linear-gradient(to left, var(--color-bg) 30%, transparent) right / 2.5rem 100% no-repeat local,
			linear-gradient(to right, color-mix(in srgb, var(--color-fg) 22%, transparent), transparent) left / 1rem 100% no-repeat scroll,
			linear-gradient(to left, color-mix(in srgb, var(--color-fg) 22%, transparent), transparent) right / 1rem 100% no-repeat scroll,
			var(--color-bg);
	}
	a {
		display: flex;
		flex: 1 0 auto;
		align-items: center;
		gap: var(--spacing-2);
		min-height: 2.75rem;
		padding: var(--spacing-2) var(--spacing-4);
		color: var(--color-body);
		text-decoration: none;
		font-size: var(--text-sm);
		white-space: nowrap;
	}
	a + a {
		border-left: 1px solid var(--color-border);
	}
	a:hover {
		background: color-mix(in srgb, var(--color-fg) 6%, transparent);
	}
	a:focus-visible {
		outline: 2px solid var(--color-primary);
		outline-offset: -2px;
	}
	a[aria-current='true'] {
		background: var(--color-fg);
		color: var(--color-bg);
	}
	.numeral {
		font-family: var(--font-mono, ui-monospace, monospace);
		font-size: var(--text-xs);
		letter-spacing: 0.08em;
		opacity: 0.6;
		min-width: 1.4em;
	}
	.name {
		font-weight: 600;
		letter-spacing: 0.02em;
	}

	@media (max-width: 720px) {
		a {
			padding: var(--spacing-2) var(--spacing-3);
		}
		.numeral {
			display: none;
		}
	}
</style>
