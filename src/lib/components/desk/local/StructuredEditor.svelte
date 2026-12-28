<!--
@component
A table or form for a document that one fits, and its text for every other. The person can change between the two.
-->
<script lang="ts">
import { untrack } from 'svelte';
import { Button, Textarea } from '#lib/components/primitives/index.ts';
import * as m from '#lib/paraglide/messages.js';
import { retypedText, shownText } from '#lib/utils/retyped-text.ts';
import type { DocumentEditorProps } from './document-editors.ts';
import GridEditor from './GridEditor.svelte';
import RecordEditor from './RecordEditor.svelte';
import { readStructured, type StructuredReading, type TextReason } from './structured-reading.ts';

let { content, readonly, name, onedit }: DocumentEditorProps = $props();

const REASON_TEXT: Record<TextReason, () => string> = {
	'too-large': m.workspace_local_text_large,
	broken: m.workspace_local_text_broken,
	'no-fit': m.workspace_local_text_no_fit,
	'newer-format': m.workspace_setup_problem_newer_format,
};

/** The text this editor last read or wrote. Any other comes from outside and is read anew. */
let known = untrack(() => content);
let reading = $state.raw(untrack(() => readStructured(name, content)));
let choseText = $state(false);

$effect.pre(() => {
	if (content === known) return;
	known = content;
	reading = readStructured(name, content);
});

const shown = $derived<StructuredReading | { as: 'text'; reason: null }>(
	choseText ? { as: 'text', reason: null } : reading,
);

function edit(next: string, from = reading) {
	if (from !== reading) return;
	known = next;
	onedit(next);
}

function change() {
	const toText = shown.as !== 'text';
	if (!toText) reading = readStructured(name, content);
	choseText = toText;
}
</script>

<div class="structured">
	<div class="view">
		<Button size="sm" variant="ghost" onclick={change}>
			{shown.as === 'text' ? m.workspace_local_edit_in_fields() : m.workspace_local_edit_as_text()}
		</Button>
		{#if shown.as === 'text' && shown.reason}<p role="status">{REASON_TEXT[shown.reason]()}</p>{/if}
	</div>
	<div class="editor">
		{#key reading}
			{#if shown.as === 'grid'}
				<GridEditor opened={shown} {readonly} onedit={edit} />
			{:else if shown.as === 'record'}
				<RecordEditor opened={shown} {content} {readonly} label={name} onedit={edit} />
			{:else}
				<Textarea
					class="h-full resize-none font-mono text-sm"
					aria-label={name}
					autocomplete="off"
					spellcheck={false}
					{readonly}
					bind:value={() => shownText(content), (typed) => edit(retypedText(content, typed))}
				/>
			{/if}
		{/key}
	</div>
</div>

<style>
	.structured {
		display: flex;
		flex-direction: column;
		height: 100%;
		min-height: 0;
	}

	.view {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--spacing-2);
		padding: var(--spacing-1) var(--spacing-3);
		border-bottom: 1px solid var(--color-border);
	}

	p {
		margin: 0;
		font-size: var(--text-fluid-xs);
		color: var(--color-muted);
	}

	.editor {
		flex: 1;
		min-height: 0;
	}
</style>
