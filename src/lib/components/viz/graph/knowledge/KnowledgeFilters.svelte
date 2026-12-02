<script lang="ts">
import { Button, Checkbox, Input } from '#lib/components/primitives/index.ts';
import type { KnowledgeData } from './knowledge-types';

interface Props {
	data: KnowledgeData;
	searchQuery?: string;
	activeEntityTypes?: Set<string>;
	activeRelationshipTypes?: Set<string>;
	onFilterChange: (filters: {
		searchQuery: string;
		activeEntityTypes: Set<string>;
		activeRelationshipTypes: Set<string>;
	}) => void;
	class?: string;
}

// svelte-ignore state_referenced_locally
let {
	data,
	searchQuery = '',
	activeEntityTypes = new Set(data.entityTypes),
	activeRelationshipTypes = new Set(data.relationshipTypes),
	onFilterChange,
	class: className,
}: Props = $props();

// svelte-ignore state_referenced_locally
let localSearch = $state(searchQuery);
// svelte-ignore state_referenced_locally
let localEntityTypes = $state(new Set(activeEntityTypes));
// svelte-ignore state_referenced_locally
let localRelTypes = $state(new Set(activeRelationshipTypes));

// Sync local state when parent resets filters (e.g. empty-state clear button)
$effect(() => {
	localSearch = searchQuery;
});
$effect(() => {
	localEntityTypes = new Set(activeEntityTypes);
});
$effect(() => {
	localRelTypes = new Set(activeRelationshipTypes);
});

function emitChange() {
	onFilterChange({
		searchQuery: localSearch,
		activeEntityTypes: new Set(localEntityTypes),
		activeRelationshipTypes: new Set(localRelTypes),
	});
}

function handleSearchInput(e: Event) {
	localSearch = (e.target as HTMLInputElement).value;
	emitChange();
}

function toggleEntityType(type: string) {
	const next = new Set(localEntityTypes);
	if (next.has(type)) {
		next.delete(type);
	} else {
		next.add(type);
	}
	localEntityTypes = next;
	emitChange();
}

function toggleRelType(type: string) {
	const next = new Set(localRelTypes);
	if (next.has(type)) {
		next.delete(type);
	} else {
		next.add(type);
	}
	localRelTypes = next;
	emitChange();
}

function clearFilters() {
	localSearch = '';
	localEntityTypes = new Set(data.entityTypes);
	localRelTypes = new Set(data.relationshipTypes);
	emitChange();
}

let hasActiveFilters = $derived(
	localSearch !== '' ||
		localEntityTypes.size !== data.entityTypes.length ||
		localRelTypes.size !== data.relationshipTypes.length,
);
</script>

<div class="knowledge-filters {className ?? ''}">
	<!-- Search -->
	<div class="filter-section">
		<label class="filter-label" for="kg-search">Search</label>
		<Input
			id="kg-search"
			type="text"
			class="search-input"
			placeholder="Search nodes..."
			value={localSearch}
			oninput={handleSearchInput}
		/>
	</div>

	<!-- Entity types -->
	<fieldset class="filter-section">
		<legend class="filter-label">Entity types</legend>
		<div class="checkbox-group">
			{#each data.entityTypes as type}
				<Checkbox
					class="checkbox-item"
					label={type}
					checked={localEntityTypes.has(type)}
					onchange={() => toggleEntityType(type)}
				/>
			{/each}
		</div>
	</fieldset>

	<!-- Relationship types -->
	<fieldset class="filter-section">
		<legend class="filter-label">Relationships</legend>
		<div class="checkbox-group">
			{#each data.relationshipTypes as type}
				<Checkbox
					class="checkbox-item"
					label={type}
					checked={localRelTypes.has(type)}
					onchange={() => toggleRelType(type)}
				/>
			{/each}
		</div>
	</fieldset>

	{#if hasActiveFilters}
		<Button variant="link" size="inline" type="button" class="clear-btn" onclick={clearFilters}>
			Clear filters
		</Button>
	{/if}
</div>

<style>
	.knowledge-filters {
		display: flex;
		flex-direction: column;
		gap: var(--spacing-4);
		padding: var(--spacing-4);
		border: 1px solid var(--color-border);
		border-radius: var(--radius-md);
		background: var(--surface-1);
		min-width: 200px;
	}

	.filter-section {
		display: flex;
		flex-direction: column;
		gap: var(--spacing-2);
		border: none;
		padding: 0;
		margin: 0;
	}

	.filter-label {
		font-size: 12px;
		font-weight: 600;
		color: var(--color-muted);
		text-transform: uppercase;
		letter-spacing: 0.05em;
		padding: 0;
	}

	/* A dense search field sized for the filter rail. */
	.filter-section :global(.search-input) {
		height: auto;
		padding: var(--spacing-2) var(--spacing-3);
		font-size: 13px;
	}

	.checkbox-group {
		display: flex;
		flex-direction: column;
		gap: var(--spacing-1);
	}

	.checkbox-group :global(.checkbox-item) {
		padding: var(--spacing-1) 0;
	}

	.knowledge-filters :global(.clear-btn.button-link) {
		font-size: 12px;
		padding: var(--spacing-2);
		border-radius: var(--radius-sm);
	}

	.knowledge-filters :global(.clear-btn.button-link:hover) {
		background: var(--color-subtle);
	}
</style>
