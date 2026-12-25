<script lang="ts">
import { cellLabel } from '#lib/desk/formula.ts';
import { COLUMNS, type SheetEditor } from './sheet-editor.ts';

interface Props {
	editor: SheetEditor;
	cells: number;
	read: (text: string) => string;
}

let { editor, cells, read }: Props = $props();
const rows = $derived(Math.max(4, Math.ceil(cells / COLUMNS)));
</script>

<table>
	<tbody>
		{#each { length: rows } as _, row}
			<tr>
				{#each { length: COLUMNS } as _, col}
					<td>{read(editor.shown(cellLabel(col, row)))}</td>
				{/each}
			</tr>
		{/each}
	</tbody>
</table>
