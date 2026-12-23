<script lang="ts">
import { onMount } from 'svelte';
import { MarkdownProse } from '#lib/components/composites/markdown/index.ts';
import { Textarea } from '#lib/components/primitives/index.ts';
import { renderMarkdown } from '#lib/utils/markdown.ts';
import { DOCUMENT_FIXTURE } from './supply-fixtures.ts';
import type { SupplyPanelProps } from './supply-panel.ts';

let { documentKey, unit, producer, sessions, command }: SupplyPanelProps = $props();

// svelte-ignore state_referenced_locally
const opened = sessions.document(documentKey, DOCUMENT_FIXTURE);
const doc = opened.doc;
const html = $derived(renderMarkdown(doc.text));

// svelte-ignore state_referenced_locally
const edits = producer.editRecord(unit, documentKey);
if (opened.origin === 'local-storage') edits.settle('local-storage', 'restored');
if (opened.edited) edits.settle('memory', 'restored');

let handledCommand = 0;
$effect(() => {
	if (!command || command.seq === handledCommand) return;
	handledCommand = command.seq;
	if (command.id === 'toggle-preview') doc.preview = !doc.preview;
});

let stopSave: (() => void) | null = null;

function save() {
	sessions.saveDocument(documentKey);
	edits.settle('memory', 'saved');
	edits.settle('local-storage', 'saved');
}

function scheduleSave() {
	stopSave?.();
	const timer = setTimeout(() => {
		save();
		stopSave?.();
		stopSave = null;
	}, 400);
	stopSave = producer.startWork(unit, 'timer', 'autosave', () => clearTimeout(timer));
}

onMount(() => {
	const onStorage = (event: StorageEvent) => {
		if (event.key !== sessions.storageKey || !event.newValue) return;
		const text = JSON.parse(event.newValue).documents?.[documentKey]?.text as string | undefined;
		if (typeof text === 'string' && text !== doc.text) doc.text = text;
	};
	window.addEventListener('storage', onStorage);
	const stopListening = producer.startWork(unit, 'listener', 'cross-tab-sync', () =>
		window.removeEventListener('storage', onStorage),
	);
	return () => {
		if (stopSave) {
			save();
			stopSave();
		}
		stopListening();
		edits.release();
	};
});
</script>

<div class="flex flex-col gap-3 h-full min-h-0 p-3 overflow-auto" data-testid="supply-document">
	<Textarea
		bind:value={doc.text}
		oninput={scheduleSave}
		aria-label="Notes source"
		rows={8}
		class="font-mono"
	/>
	{#if doc.preview}
		<section aria-label="Notes preview">
			<MarkdownProse {html} />
		</section>
	{/if}
</div>

