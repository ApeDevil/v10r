<script lang="ts">
import { TagSelectable } from '#lib/components/primitives/tag/index.ts';

interface Props {
	active: string;
	onchange: (filter: string) => void;
}

let { active, onchange }: Props = $props();

const filters = [
	{ key: 'all', label: 'All' },
	{ key: 'mentions', label: 'Mentions' },
	{ key: 'system', label: 'System' },
];
</script>

<nav class="notification-filters" aria-label="Filter notifications">
	{#each filters as filter}
		<!-- One filter is always on: pressing the active chip again keeps it. -->
		<TagSelectable
			label={filter.label}
			bind:pressed={() => active === filter.key, (pressed) => pressed && onchange(filter.key)}
		/>
	{/each}
</nav>

<style>
	.notification-filters {
		display: flex;
		gap: var(--spacing-1);
		padding: var(--spacing-3) var(--spacing-4);
		border-bottom: 1px solid var(--color-border);
	}
</style>
