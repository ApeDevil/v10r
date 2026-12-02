<script lang="ts">
import {
	Badge,
	Pagination,
	Table,
	Body as TableBody,
	Cell as TableCell,
	Header as TableHeader,
	HeaderCell as TableHeaderCell,
	Row as TableRow,
} from '#lib/components/index.ts';
import { Checkbox, Input, Select } from '#lib/components/primitives/index.ts';
import { createSelection } from '#lib/state/selection.svelte.ts';
import {
	DEPARTMENTS,
	type Department,
	EMPLOYEES,
	formatSalary,
	formatStartDate,
	type SortDirection,
	type SortKey,
	type Status,
} from '../_data/mock-data';

let search = $state('');
let departmentFilter = $state<Department | ''>('');
let sortKey = $state<SortKey>('name');
let sortDir = $state<SortDirection>('asc');
let currentPage = $state(1);
const PAGE_SIZES = [4, 6, 8, 12];
let pageSize = $state(6);
// F-12: the selection authority for this table; the header speaks for the visible page.
const selection = createSelection<string>();

// Filter → Sort → Paginate pipeline
let filtered = $derived.by(() => {
	let result = EMPLOYEES;
	if (departmentFilter) {
		result = result.filter((e) => e.department === departmentFilter);
	}
	if (search) {
		const q = search.toLowerCase();
		result = result.filter(
			(e) =>
				e.name.toLowerCase().includes(q) || e.email.toLowerCase().includes(q) || e.department.toLowerCase().includes(q),
		);
	}
	return result;
});

let sorted = $derived.by(() => {
	const key = sortKey;
	const dir = sortDir === 'asc' ? 1 : -1;
	return [...filtered].sort((a, b) => {
		const av = a[key];
		const bv = b[key];
		if (typeof av === 'number' && typeof bv === 'number') return (av - bv) * dir;
		return String(av).localeCompare(String(bv)) * dir;
	});
});

let totalPages = $derived(Math.max(1, Math.ceil(sorted.length / pageSize)));
let paginated = $derived(sorted.slice((currentPage - 1) * pageSize, currentPage * pageSize));
let rangeStart = $derived(sorted.length === 0 ? 0 : (currentPage - 1) * pageSize + 1);
let rangeEnd = $derived(Math.min(currentPage * pageSize, sorted.length));

// Reset page on filter/sort/pageSize change
$effect(() => {
	search;
	departmentFilter;
	sortKey;
	sortDir;
	pageSize;
	currentPage = 1;
});

let pageIds = $derived(paginated.map((e) => e.id));

function toggleSort(key: SortKey) {
	if (sortKey === key) {
		sortDir = sortDir === 'asc' ? 'desc' : 'asc';
	} else {
		sortKey = key;
		sortDir = 'asc';
	}
}

function statusVariant(status: Status) {
	if (status === 'active') return 'success' as const;
	if (status === 'on-leave') return 'warning' as const;
	return 'error' as const;
}

const columns: { key: SortKey; label: string; align?: 'right' }[] = [
	{ key: 'name', label: 'Name' },
	{ key: 'email', label: 'Email' },
	{ key: 'department', label: 'Department' },
	{ key: 'salary', label: 'Salary', align: 'right' },
	{ key: 'status', label: 'Status' },
	{ key: 'startDate', label: 'Start Date' },
];
</script>

<section id="tbl-cartograph" class="section">
	<h2 class="section-title">Cartograph</h2>
	<p class="section-description">Surveyor's grid combining sorting, filtering, pagination, and row selection. The full interactive data table experience.</p>

	<div class="demos">
		<div class="cartograph-frame">
			<div class="cartograph-main">
				<div class="cartograph-controls">
					<Input
						class="flex-1 min-w-[150px]"
						placeholder="Search..."
						bind:value={search}
						aria-label="Search employees"
					/>
					<Select
						options={[
							{ value: '', label: 'All departments' },
							...DEPARTMENTS.map((d) => ({ value: d, label: d })),
						]}
						bind:value={departmentFilter}
						placeholder="All departments"
					/>
					{#if selection.size > 0}
						<span class="carto-selection-count">{selection.size} selected</span>
					{/if}
				</div>

				<div class="table-container">
					<Table>
						<TableHeader>
							<TableRow hoverable={false}>
								<TableHeaderCell class="w-12">
									<Checkbox
										checked={selection.allOf(pageIds)}
										indeterminate={selection.someOf(pageIds)}
										aria-label="Select all on this page"
										onchange={() => selection.toggleAll(pageIds)}
									/>
								</TableHeaderCell>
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
							{#each paginated as emp (emp.id)}
								<TableRow class={selection.has(emp.id) ? 'row-selected' : ''}>
									<TableCell>
										<Checkbox
											checked={selection.has(emp.id)}
											aria-label="Select {emp.name}"
											onchange={() => selection.toggle(emp.id)}
										/>
									</TableCell>
									<TableCell class="font-medium">{emp.name}</TableCell>
									<TableCell class="text-muted">{emp.email}</TableCell>
									<TableCell>{emp.department}</TableCell>
									<TableCell class="text-right tabular-nums">{formatSalary(emp.salary)}</TableCell>
									<TableCell>
										<Badge variant={statusVariant(emp.status)}>{emp.status}</Badge>
									</TableCell>
									<TableCell>{formatStartDate(emp.startDate)}</TableCell>
								</TableRow>
							{/each}
							{#if paginated.length === 0}
								<TableRow hoverable={false}>
									<TableCell class="empty-state" colspan={7}>
										No matching records found.
									</TableCell>
								</TableRow>
							{/if}
						</TableBody>
					</Table>
				</div>

				<div class="cartograph-footer">
					<span class="showing-text">
						{#if sorted.length > 0}
							Showing {rangeStart}–{rangeEnd} of {sorted.length}
						{:else}
							No results
						{/if}
					</span>

					<Pagination
						{currentPage}
						{totalPages}
						onPageChange={(p) => currentPage = p}
						maxPages={5}
					/>

					<Select
						class="w-auto min-w-32"
						options={PAGE_SIZES.map((n) => ({ value: String(n), label: `${n} / page` }))}
						bind:value={() => String(pageSize), (v) => (pageSize = Number(v))}
						aria-label="Rows per page"
					/>
				</div>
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

	.cartograph-frame {
		border: 1px solid var(--color-border);
		border-radius: var(--radius-lg);
	}

	.cartograph-main {
		padding: var(--spacing-6);
		display: flex;
		flex-direction: column;
		gap: var(--spacing-4);
	}

	.cartograph-controls {
		display: flex;
		gap: var(--spacing-3);
		flex-wrap: wrap;
		align-items: center;
	}

	.carto-selection-count {
		font-size: var(--text-fluid-sm);
		font-weight: 600;
		color: var(--color-primary);
		white-space: nowrap;
	}

	.table-container {
		width: 100%;
		overflow-x: auto;
	}

	:global(.row-selected) {
		background-color: color-mix(in srgb, var(--color-primary) 8%, transparent) !important;
	}

	:global(.empty-state) {
		text-align: center;
		color: var(--color-muted);
		font-style: italic;
	}

	.cartograph-footer {
		display: flex;
		align-items: center;
		justify-content: space-between;
		flex-wrap: wrap;
		gap: var(--spacing-3);
		padding-top: var(--spacing-3);
		border-top: 1px solid var(--color-border);
	}

	.showing-text {
		font-size: var(--text-fluid-sm);
		color: var(--color-muted);
		white-space: nowrap;
	}

</style>
