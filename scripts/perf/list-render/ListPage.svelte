<script lang="ts">
import { VirtualList } from '#lib/components/primitives/virtual-list/index.ts';
import FullList from './FullList.svelte';
import { countContent, countSlice, publish, type Row, rowsOf } from './list-page.ts';

const query = new URLSearchParams(location.search);
const List = query.get('list') === 'full' ? FullList : VirtualList;
const noted = query.has('notes');
const byId = query.get('key') === 'id' ? { key: (row: Row) => row.id } : {};

let items = $state.raw<Row[]>(countSlice(rowsOf(Number(query.get('rows') ?? 10_000))));

publish((next) => {
	items = countSlice(next(items));
});
</script>

<List {items} itemHeight={32} height="640px" label="Rows" {...byId}>
	{#snippet row(item: Row, index: number)}
		<span>#{index + 1}</span>
		<span>{countContent(item.name)}</span>
		<span>{item.value}</span>
		{#if noted}<input aria-label="Note" />{/if}
	{/snippet}
</List>
