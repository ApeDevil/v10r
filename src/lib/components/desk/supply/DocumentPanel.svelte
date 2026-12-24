<script lang="ts">
import { type Component, onDestroy, onMount } from 'svelte';
import PanelEmptyState from '#lib/components/desk/PanelEmptyState.svelte';
import { Button, Textarea } from '#lib/components/primitives/index.ts';
import type { SupplyUnitRef } from '#lib/desk/supply-log.ts';
import { renderMarkdown } from '#lib/utils/markdown.ts';
import { DOCUMENT_FIXTURE } from './supply-fixtures.ts';
import type { SupplyPanelProps, SupplyPreviewProps } from './supply-panel.ts';
import type { SupplyFailure } from './supply-producer.ts';

let { documentKey, unit, producer, sessions, command, parts }: SupplyPanelProps = $props();

// svelte-ignore state_referenced_locally
const opened = sessions.document(documentKey, DOCUMENT_FIXTURE);
const doc = opened.doc;
const html = $derived(renderMarkdown(doc.text));

// svelte-ignore state_referenced_locally
const edits = producer.editRecord(unit, documentKey);
if (opened.origin === 'local-storage') edits.settle('local-storage', 'restored');
if (opened.edited) edits.settle('memory', 'restored');

// svelte-ignore state_referenced_locally
const preview = parts['notes-preview'];
// svelte-ignore state_referenced_locally
const previewUnit: SupplyUnitRef = { kind: 'code', id: preview.code, parent: unit.id };
let Preview = $state<Component<SupplyPreviewProps> | null>(null);
let previewFailure = $state<SupplyFailure | null>(null);
let previewAttempt = $state(0);
let previewHeld = false;

async function loadPreview() {
	previewAttempt += 1;
	previewFailure = null;
	try {
		Preview = await producer.supply(preview, previewUnit);
	} catch (error) {
		previewFailure = error as SupplyFailure;
	}
}

function openPreview() {
	if (Preview || previewAttempt > 0) return;
	Preview = producer.reuse(preview);
	if (!Preview) void loadPreview();
}

function retryPreview() {
	producer.emit(previewUnit, 'retried', { attempt: previewAttempt + 1 });
	void loadPreview();
}

function holdPreview() {
	if (previewHeld) return;
	previewHeld = true;
	producer.acquire(unit, preview.code);
}

if (doc.preview) openPreview();

onDestroy(() => {
	if (previewHeld) producer.release(unit, preview.code);
});

let handledCommand = 0;
$effect(() => {
	if (!command || command.seq === handledCommand) return;
	handledCommand = command.seq;
	if (command.id === 'toggle-preview') {
		doc.preview = !doc.preview;
		if (doc.preview) openPreview();
	}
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
			{#if Preview}
				<Preview {html} onready={holdPreview} />
			{:else if previewFailure}
				<PanelEmptyState icon="i-lucide-triangle-alert" title="Could not load Notes preview" description={previewFailure.reason}>
					<Button size="sm" onclick={retryPreview}>Retry</Button>
					{#if previewAttempt > 1}
						<Button size="sm" variant="outline" onclick={() => location.reload()}>Reload page</Button>
					{/if}
				</PanelEmptyState>
			{:else}
				<PanelEmptyState icon="i-lucide-file-text" title="Loading Notes preview…" />
			{/if}
		</section>
	{/if}
</div>

