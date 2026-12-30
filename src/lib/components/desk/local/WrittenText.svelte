<!--
@component
A text with the tools for writing it. Markdown gets the ones that set marks as well.
-->
<script lang="ts">
import type { DocumentEditorProps } from './document-editors.ts';
import type { EditedField } from './markdown-tools.ts';
import TextSource from './TextSource.svelte';
import TextTools from './TextTools.svelte';
import { shownText } from './typed-text.ts';

let { marks = false, ...editing }: DocumentEditorProps & { marks?: boolean } = $props();

let source = $state<ReturnType<typeof import('./TextSource.svelte').default>>();
let tools = $state<ReturnType<typeof import('./TextTools.svelte').default>>();

const field: EditedField = {
	read: () => source?.selection() ?? null,
	change: (change) => source?.change(change),
	selectText: (start, end) => source?.selectText(start, end),
};

function shortcut(event: KeyboardEvent) {
	if (!marks || event.altKey || event.shiftKey || !(event.ctrlKey || event.metaKey) || event.code !== 'KeyB') return;
	event.preventDefault();
	event.stopPropagation();
	tools?.use('bold');
}
</script>

<div class="written">
	<TextTools bind:this={tools} text={shownText(editing.content)} {field} readonly={editing.readonly} {marks} />
	<div class="source"><TextSource bind:this={source} onkeydown={shortcut} {...editing} /></div>
</div>

<style>
	.written {
		display: flex;
		flex-direction: column;
		min-width: 0;
		height: 100%;
		min-height: 0;
	}

	.source {
		flex: 1;
		min-height: 0;
	}
</style>
