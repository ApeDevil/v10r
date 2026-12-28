<script lang="ts">
import type { Component } from 'svelte';
import type { MenuBarMenu } from '#lib/components/composites/menu-bar/types.ts';
import { Button } from '#lib/components/primitives/index.ts';
import * as m from '#lib/paraglide/messages.js';
import type { DocumentId } from '#lib/workspace/identity.ts';
import { getPanelMenus } from '../panel-menus.state.svelte.ts';
import { DOCUMENT_EDITORS, type DocumentEditorProps } from './document-editors.ts';
import { refusalText } from './local-messages.ts';
import { localWorkspaceSession } from './local-workspace-session.svelte.ts';
import { endingOf, nameOf } from './project-tree.ts';
import TextSource from './TextSource.svelte';

interface Props {
	panelId: string;
	documentId: DocumentId;
	onopen: (document: DocumentId) => void;
}

let { panelId, documentId, onopen }: Props = $props();

const session = localWorkspaceSession();
const panelMenus = getPanelMenus();

const document = $derived(session.documents.get(documentId));
const status = $derived(document?.status);
const refusal = $derived(document?.text?.obstacle?.kind === 'failed' ? document.text.obstacle.refusal.reason : null);
const fileIsGone = $derived(refusal === 'missing' || refusal === 'damaged');
const ending = $derived(document && endingOf(document.path));
let Editor = $state.raw<Component<DocumentEditorProps> | null>(null);

const statusText = $derived.by(() => {
	switch (status) {
		case 'saved':
			return m.workspace_local_saved({ folder: session.connection?.folder.name ?? '' });
		case 'only-in-this-tab':
			return m.workspace_local_only_in_tab();
		case 'saving':
			return m.workspace_local_saving();
		case 'failed':
			return `${m.workspace_local_not_saved()} ${refusal ? refusalText(refusal) : ''}`;
		case 'unconfirmed':
			return m.workspace_local_unconfirmed();
		default:
			return m.workspace_local_not_saved();
	}
});

const menus = $derived<MenuBarMenu[]>([
	{
		label: 'File',
		items: [
			{
				label: 'Save',
				icon: 'i-lucide-save',
				shortcut: 'Ctrl+S',
				onSelect: () => void document?.save(),
			},
		],
	},
]);

/** Text can be typed in any case: an editor that cannot be loaded leaves the plain one. */
$effect(() => {
	const load = ending ? DOCUMENT_EDITORS[ending] : undefined;
	let current = true;
	Editor = load ? null : TextSource;
	load?.()
		.then(
			(loaded) => loaded.default,
			() => TextSource,
		)
		.then((editor) => {
			if (current) Editor = editor;
		});
	return () => {
		current = false;
	};
});

$effect(() => panelMenus.register(panelId, { menuBar: menus }));
</script>

{#snippet keptText(heading: string, content: string)}
	<details>
		<summary>{heading}</summary>
		<pre>{content}</pre>
	</details>
{/snippet}

<div class="local-document">
	{#if document?.phase.name === 'refused'}
		{@const { reason, recovered } = document.phase}
		<div class="notice" role="alert">
			<p>{refusalText(reason)}</p>
			{#if recovered !== null}
				{@render keptText(m.workspace_local_recovered(), recovered)}
				<Button size="sm" onclick={() => document.writeAgain(recovered)}>{m.workspace_local_write_again()}</Button>
			{:else}
				<Button size="sm" variant="outline" onclick={() => document.retry()}>{m.workspace_local_retry()}</Button>
			{/if}
		</div>
	{:else if document?.text}
		{@const { text } = document}
		{@const editing: DocumentEditorProps = {
			content: text.content,
			readonly: document.lastSave !== null,
			label: nameOf(document.path),
			onedit: (content) => document.edit(content),
			documentAt: (target) => session.linkedDocument(document, target),
			onopen,
		}}
		<div class="status">
			<span role="status" data-status={status}>{statusText}</span>
			{#if fileIsGone}
				<Button size="sm" onclick={() => document.writeAgain(text.content)}>{m.workspace_local_write_again()}</Button>
			{:else if status === 'failed' || status === 'unconfirmed'}
				<Button size="sm" onclick={() => document.retry()}>{m.workspace_local_retry()}</Button>
			{:else if status === 'unsaved'}
				<Button size="sm" variant="outline" onclick={() => document.save()}>{m.workspace_local_save()}</Button>
			{/if}
		</div>
		{#if status === 'conflict' && document.stored}
			<div class="notice" role="alert">
				<p>{m.workspace_local_conflict()}</p>
				{@render keptText(m.workspace_local_stored_text(), document.stored.content)}
				<div class="choices">
					<Button size="sm" onclick={() => document.resolve('typed')}>{m.workspace_local_keep_typed()}</Button>
					<Button size="sm" variant="outline" onclick={() => document.resolve('stored')}>{m.workspace_local_use_stored()}</Button>
				</div>
			</div>
		{:else if document.lastSave}
			<div class="notice" role="alert">
				<p>{document.lastSave.interrupted ? m.workspace_local_interrupted() : m.workspace_local_changed_elsewhere()}</p>
				{@render keptText(m.workspace_local_last_save(), document.lastSave.content)}
				<div class="choices">
					<Button size="sm" onclick={() => document.settleLastSave('stored')}>{m.workspace_local_keep_stored()}</Button>
					<Button size="sm" variant="outline" onclick={() => document.settleLastSave('last-save')}>{m.workspace_local_use_last_save()}</Button>
				</div>
			</div>
		{/if}
		<div class="editor">
			{#if Editor}<Editor {...editing} />{/if}
		</div>
	{/if}
</div>

<style>
	.local-document {
		display: flex;
		flex-direction: column;
		height: 100%;
		min-height: 0;
	}

	.status,
	.choices {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--spacing-2);
	}

	.status {
		min-height: 2.5rem;
		padding: var(--spacing-1) var(--spacing-3);
		font-size: var(--text-fluid-xs);
		color: var(--color-muted);
		border-bottom: 1px solid var(--color-border);
	}

	.status span {
		flex: 1;
	}

	.notice {
		display: grid;
		justify-items: start;
		gap: var(--spacing-2);
		padding: var(--spacing-3);
		font-size: var(--text-fluid-sm);
		border-bottom: 1px solid var(--color-warning);
	}

	.notice p {
		margin: 0;
	}

	.notice :global(details) {
		width: 100%;
	}

	pre {
		max-height: 12rem;
		margin: var(--spacing-2) 0 0;
		overflow: auto;
		font-size: var(--text-fluid-xs);
		white-space: pre-wrap;
		overflow-wrap: anywhere;
	}

	.editor {
		flex: 1;
		min-height: 0;
	}
</style>
