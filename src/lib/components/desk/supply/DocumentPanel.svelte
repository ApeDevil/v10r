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
producer.emit(unit, 'data-settled', {
	resource: `document-session:${documentKey}`,
	outcome: 'ok',
	bytes: null,
	cache: opened.origin === 'local-storage' ? 'unknown' : 'memory',
	revalidated: null,
	store: opened.origin === 'local-storage' ? 'local-storage' : 'memory',
	edit: opened.origin === 'fixture' ? 'saved' : 'restored',
});

let handledCommand = 0;
$effect(() => {
	if (!command || command.seq === handledCommand) return;
	handledCommand = command.seq;
	if (command.id === 'toggle-preview') doc.preview = !doc.preview;
});

let stopSave: (() => void) | null = null;

function scheduleSave() {
	stopSave?.();
	const timer = setTimeout(() => {
		sessions.saveDocuments();
		producer.emit(unit, 'data-settled', {
			resource: `document-session:${documentKey}`,
			outcome: 'ok',
			bytes: null,
			cache: 'memory',
			revalidated: null,
			store: 'local-storage',
			edit: 'saved',
		});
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
			sessions.saveDocuments();
			stopSave();
		}
		stopListening();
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

