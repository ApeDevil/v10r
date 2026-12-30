<!--
@component
The texts a document had before, newest first. One can be looked at, and restored as an ordinary change.
-->
<script lang="ts">
import { untrack } from 'svelte';
import { Button, Dialog } from '#lib/components/primitives/index.ts';
import { byteText } from '#lib/i18n/byte-text.ts';
import { formatDate, getLocale } from '#lib/i18n/index.ts';
import * as m from '#lib/paraglide/messages.js';
import type { EarlierRevision } from '#lib/workspace/storage.ts';
import type { LocalDocument } from './local-document.svelte.ts';
import { endingOf, nameOf } from './project-tree.ts';

interface Props {
	document: LocalDocument;
	name: string;
	onclose: () => void;
}

let { document, name, onclose }: Props = $props();

let versions = $state.raw<EarlierRevision[] | null | undefined>(undefined);
let chosen = $state.raw<{ version: EarlierRevision; text: string | null } | null>(null);
let notRestored = $state(false);
let restoring = $state(false);

untrack(() => document)
	.earlierVersions()
	.then((found) => {
		versions = found;
	});

const isStructured = $derived(['.csv', '.json'].includes(endingOf(document.path) ?? ''));

const written = ({ writtenAt }: EarlierRevision) =>
	formatDate(new Date(writtenAt), getLocale(), { dateStyle: 'medium', timeStyle: 'medium' });

async function show(version: EarlierRevision) {
	notRestored = false;
	const text = await document.earlierText(version);
	chosen = { version, text };
}

async function restore(text: string) {
	restoring = true;
	const restored = await document.goBackTo(text);
	restoring = false;
	if (restored) onclose();
	else notRestored = true;
}
</script>

<Dialog
	bind:open={() => true, (open) => { if (!open) onclose(); }}
	title={m.workspace_local_versions_title({ name })}
	description={versions?.length ? m.workspace_local_versions_choose() : undefined}
	class="sm:max-w-3xl"
>
	{#if versions === null}
		<p role="alert">{m.workspace_local_versions_unreadable()}</p>
	{:else if versions?.length === 0}
		<p>{m.workspace_local_versions_none()}</p>
	{:else if versions}
		<div class="versions">
			<ul>
				{#each versions as version (version.revision)}
					<li>
						<Button
							class="w-full justify-start"
							size="sm"
							variant={chosen?.version.revision === version.revision ? 'secondary' : 'ghost'}
							aria-pressed={chosen?.version.revision === version.revision}
							onclick={() => show(version)}
						>
							{written(version)} · {byteText(version.bytes, getLocale())}
						</Button>
					</li>
				{/each}
			</ul>
			{#if chosen}
				{@const { text } = chosen}
				<div class="chosen">
					{#if text === null}
						<p role="alert">{m.workspace_local_versions_unreadable()}</p>
					{:else}
						{#if isStructured}
							{#await import('./StructuredPreview.svelte') then { default: StructuredPreview }}
								{#key text}<StructuredPreview name={nameOf(document.path)} {text} />{/key}
							{:catch}
								<pre data-testid="earlier-text">{text}</pre>
							{/await}
						{:else}
							<pre data-testid="earlier-text">{text}</pre>
						{/if}
						<Button size="sm" disabled={restoring} onclick={() => restore(text)}>{m.workspace_local_restore()}</Button>
					{/if}
					{#if notRestored}<p role="alert">{m.workspace_local_versions_not_restored()}</p>{/if}
				</div>
			{/if}
		</div>
	{/if}
</Dialog>

<style>
	.versions {
		display: grid;
		gap: var(--spacing-3);
	}

	@media (min-width: 40rem) {
		.versions {
			grid-template-columns: 18rem minmax(0, 1fr);
		}
	}

	ul {
		max-height: min(50dvh, 24rem);
		margin: 0;
		padding: 0;
		overflow: auto;
		list-style: none;
	}

	.chosen {
		display: grid;
		align-content: start;
		justify-items: start;
		gap: var(--spacing-3);
	}

	pre {
		width: 100%;
		max-height: min(50dvh, 24rem);
		margin: 0;
		padding: var(--spacing-2);
		overflow: auto;
		font-size: var(--text-fluid-xs);
		white-space: pre-wrap;
		overflow-wrap: anywhere;
		border: 1px solid var(--color-border);
		border-radius: var(--radius-md);
	}

	p {
		margin: 0;
		font-size: var(--text-fluid-sm);
	}
</style>
