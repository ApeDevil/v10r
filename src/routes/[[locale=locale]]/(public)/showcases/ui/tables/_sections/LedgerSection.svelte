<script lang="ts">
import {
	Table,
	Body as TableBody,
	Cell as TableCell,
	Header as TableHeader,
	HeaderCell as TableHeaderCell,
	Row as TableRow,
} from '#lib/components/index.ts';
import { EMPLOYEES, formatSalary, formatStartDate, type SortDirection, type SortKey } from '../_data/mock-data';

let sortKey = $state<SortKey | null>(null);
let sortDir = $state<SortDirection>('asc');

const columns: { key: SortKey; label: string; align?: 'right' }[] = [
	{ key: 'name', label: 'Name' },
	{ key: 'department', label: 'Department' },
	{ key: 'role', label: 'Role' },
	{ key: 'salary', label: 'Salary', align: 'right' },
	{ key: 'startDate', label: 'Start Date' },
];

function toggleSort(key: SortKey) {
	if (sortKey === key) {
		if (sortDir === 'asc') {
			sortDir = 'desc';
		} else {
			sortKey = null;
			sortDir = 'asc';
		}
	} else {
		sortKey = key;
		sortDir = 'asc';
	}
}

function ariaSortValue(key: SortKey): 'ascending' | 'descending' | 'none' {
	if (sortKey !== key) return 'none';
	return sortDir === 'asc' ? 'ascending' : 'descending';
}

let sorted = $derived.by(() => {
	if (!sortKey) return EMPLOYEES;
	const key = sortKey;
	const dir = sortDir === 'asc' ? 1 : -1;
	return [...EMPLOYEES].sort((a, b) => {
		const av = a[key];
		const bv = b[key];
		if (typeof av === 'number' && typeof bv === 'number') return (av - bv) * dir;
		return String(av).localeCompare(String(bv)) * dir;
	});
});
</script>

<section id="tbl-ledger" class="section">
	<h2 class="section-title">Ledger</h2>
	<p class="section-description">Classical financial ledger with click-to-sort columns. Three-state toggle: ascending, descending, unsorted.</p>

	<div class="demos">
		<div class="ledger-frame">
				<div class="table-container">
					<Table>
						<TableHeader>
							<TableRow hoverable={false}>
								{#each columns as col}
									<TableHeaderCell class={col.align === 'right' ? 'text-right' : ''}
										sort={sortKey === col.key ? (sortDir === 'asc' ? 'ascending' : 'descending') : 'none'}
										onsort={() => toggleSort(col.key)}
									>
										{col.label}
									</TableHeaderCell>
								{/each}
							</TableRow>
						</TableHeader>
						<TableBody>
							{#each sorted as emp (emp.id)}
								<TableRow>
									<TableCell>{emp.name}</TableCell>
									<TableCell>{emp.department}</TableCell>
									<TableCell>{emp.role}</TableCell>
									<TableCell class="text-right tabular-nums">{formatSalary(emp.salary)}</TableCell>
									<TableCell>{formatStartDate(emp.startDate)}</TableCell>
								</TableRow>
							{/each}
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

	.ledger-frame {
		padding: var(--spacing-6);
		border: 1px solid var(--color-border);
		border-radius: var(--radius-lg);
	}

	.table-container {
		width: 100%;
		overflow-x: auto;
	}

</style>
