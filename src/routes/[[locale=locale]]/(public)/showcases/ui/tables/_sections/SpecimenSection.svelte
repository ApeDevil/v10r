<script lang="ts">
import {
	Badge,
	Table,
	Body as TableBody,
	Cell as TableCell,
	Header as TableHeader,
	HeaderCell as TableHeaderCell,
	Row as TableRow,
} from '#lib/components/index.ts';
import { Button, Checkbox } from '#lib/components/primitives/index.ts';
import { createSelection } from '#lib/state/selection.svelte.ts';
import { EMPLOYEES, type Status } from '../_data/mock-data';

// F-12: the selection authority for this table (feature-owned, keys only).
const selection = createSelection<string>();
const ids = EMPLOYEES.map((e) => e.id);

function statusVariant(status: Status) {
	if (status === 'active') return 'success' as const;
	if (status === 'on-leave') return 'warning' as const;
	return 'error' as const;
}
</script>

<section id="tbl-specimen" class="section">
	<h2 class="section-title">Specimen</h2>
	<p class="section-description">Scientific catalog with checkbox row selection. Header checkbox supports indeterminate state for partial selection.</p>

	<div class="demos">
		<div class="specimen-frame">
			{#if selection.size > 0}
				<div class="selection-toolbar">
					<span class="selection-count">{selection.size} selected</span>
					<Button variant="ghost" size="sm" onclick={() => selection.clear()}>Clear selection</Button>
				</div>
			{/if}

			<div class="table-container">
				<Table>
					<TableHeader>
						<TableRow hoverable={false}>
							<TableHeaderCell class="w-12">
								<Checkbox
									checked={selection.allOf(ids)}
									indeterminate={selection.someOf(ids)}
									aria-label="Select all"
									onchange={() => selection.toggleAll(ids)}
								/>
							</TableHeaderCell>
							<TableHeaderCell>Name</TableHeaderCell>
							<TableHeaderCell>Department</TableHeaderCell>
							<TableHeaderCell>Rating</TableHeaderCell>
							<TableHeaderCell class="text-right">Projects</TableHeaderCell>
							<TableHeaderCell>Status</TableHeaderCell>
						</TableRow>
					</TableHeader>
					<TableBody>
						{#each EMPLOYEES as emp (emp.id)}
							<TableRow class={selection.has(emp.id) ? 'row-selected' : ''}>
								<TableCell>
									<Checkbox
										checked={selection.has(emp.id)}
										aria-label="Select {emp.name}"
										onchange={() => selection.toggle(emp.id)}
									/>
								</TableCell>
								<TableCell class="font-medium">{emp.name}</TableCell>
								<TableCell>{emp.department}</TableCell>
								<TableCell>
									<span class="rating" aria-label="{emp.rating} out of 5 stars">
										{#each Array(5) as _, i}
											<span class="i-lucide-star star" class:filled={i < emp.rating} ></span>
										{/each}
									</span>
								</TableCell>
								<TableCell class="text-right tabular-nums">{emp.projects}</TableCell>
								<TableCell>
									<Badge variant={statusVariant(emp.status)}>{emp.status}</Badge>
								</TableCell>
							</TableRow>
						{/each}
						{#if EMPLOYEES.length === 0}
							<TableRow hoverable={false}>
								<TableCell class="empty-text" colspan={6}>
									No specimens catalogued.
								</TableCell>
							</TableRow>
						{/if}
					</TableBody>
				</Table>
			</div>
		</div>
	</div>
</section>

<style>
	.section {
		scroll-margin-top: 5rem;
		margin-bottom: var(--spacing-8);
	}

	.section-title {
		font-size: var(--text-fluid-2xl);
		font-weight: 700;
		margin: 0 0 var(--spacing-2) 0;
		color: var(--color-fg);
	}

	.section-description {
		margin: 0 0 var(--spacing-7) 0;
		font-size: var(--text-fluid-base);
		color: var(--color-muted);
		line-height: 1.6;
	}

	.demos {
		display: flex;
		flex-direction: column;
		gap: var(--spacing-6);
	}

	.specimen-frame {
		padding: var(--spacing-6);
		border: 1px solid var(--color-border);
		border-radius: var(--radius-lg);
	}

	.selection-toolbar {
		display: flex;
		align-items: center;
		gap: var(--spacing-3);
		padding: var(--spacing-3) var(--spacing-4);
		margin-bottom: var(--spacing-4);
		border-radius: var(--radius-md);
		font-size: var(--text-fluid-sm);
		background-color: color-mix(in srgb, var(--color-primary) 8%, transparent);
	}

	.selection-count {
		font-weight: 600;
		color: var(--color-fg);
	}

	.table-container {
		width: 100%;
		overflow-x: auto;
	}

	:global(.row-selected) {
		background-color: color-mix(in srgb, var(--color-primary) 8%, transparent) !important;
	}

	.rating {
		display: inline-flex;
		gap: 1px;
	}

	.star {
		width: 0.875rem;
		height: 0.875rem;
		color: var(--color-border);
	}

	.star.filled {
		color: var(--color-warning);
	}

	:global(.empty-text) {
		text-align: center;
		color: var(--color-muted);
		font-style: italic;
	}
</style>
