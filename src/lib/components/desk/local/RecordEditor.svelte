<script lang="ts">
import { untrack } from 'svelte';
import { AttributeEditor, createAttributeEditor } from '#lib/components/composites/attributes/index.ts';
import { type RecordReading, recordEngine, recordText } from './structured-reading.ts';

interface Props {
	/** Read once. Another document needs another editor. */
	opened: RecordReading;
	/** The text it was read from, which comes back when every change is undone. */
	content: string;
	readonly: boolean;
	label: string;
	onedit: (content: string, from: RecordReading) => void;
}

let { opened, content, readonly, label, onedit }: Props = $props();

const from = untrack(() => opened);
const openedText = untrack(() => content);
const editor = createAttributeEditor({
	engine: recordEngine,
	initial: from.record,
	onChange: (changed) => onedit(changed === from.record ? openedText : recordText(changed), from),
});
</script>

<div class="record-editor">
	<AttributeEditor {editor} engine={recordEngine} {readonly} {label} />
</div>

<style>
	.record-editor {
		height: 100%;
		padding: var(--spacing-2) var(--spacing-3) var(--spacing-6);
		overflow-y: auto;
	}
</style>
