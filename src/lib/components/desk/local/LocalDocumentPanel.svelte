<script lang="ts">
import type { Component } from 'svelte';
import type { MenuBarMenu } from '#lib/components/composites/menu-bar/types.ts';
import { Button } from '#lib/components/primitives/index.ts';
import { byteText } from '#lib/i18n/byte-text.ts';
import { getLocale } from '#lib/i18n/index.ts';
import * as m from '#lib/paraglide/messages.js';
import type { DocumentId } from '#lib/workspace/identity.ts';
import { getPanelMenus } from '../panel-menus.state.svelte.ts';
import { DOCUMENT_EDITORS, type DocumentEditorProps } from './document-editors.ts';
import { shownName } from './document-kind.ts';
import { movedText, refusalText, unreadableText } from './local-messages.ts';
import { localWorkspaceSession } from './local-workspace-session.svelte.ts';
import { endingOf, nameOf } from './project-tree.ts';
import TextSource from './TextSource.svelte';

interface Props {
	panelId: string;
	documentId: DocumentId;
	onopen: (document: DocumentId) => void;
}

let { panelId, documentId, onopen }: Props = $props();

/** A text field takes seconds to draw a text longer than this, and the page stands still meanwhile. */
const LARGE_TEXT = 1_000_000;

const session = localWorkspaceSession();
const panelMenus = getPanelMenus();

const document = $derived(session.documents.get(documentId));
const status = $derived(document?.status);
const refusal = $derived(document?.text?.obstacle?.kind === 'failed' ? document.text.obstacle.refusal.reason : null);
const fileIsGone = $derived(document?.fileIsGone || refusal === 'missing' || refusal === 'damaged');
const moved = $derived(session.movedFiles.filter(({ id }) => id === documentId));
const ending = $derived(document && endingOf(document.path));
let Editor = $state.raw<Component<DocumentEditorProps> | null>(null);
let previewing = $state(false);
let opensLarge = $state(false);
let panel = $state<HTMLElement>();
let TextDifference = $state.raw<typeof import('./TextDifference.svelte').default | null>(null);
let StructuredDifference = $state.raw<typeof import('./StructuredDifference.svelte').default | null>(null);
let EarlierVersions = $state.raw<typeof import('./EarlierVersions.svelte').default | null>(null);

const name = $derived(document ? shownName(document.path, session.kinds.get(documentId)) : '');
const isStructured = $derived(ending === '.csv' || ending === '.json');
const isLarge = $derived(!opensLarge && (document?.openedLength ?? 0) > LARGE_TEXT);
const otherText = $derived.by(() => {
	if (!document?.text) return null;
	if (status === 'conflict' && document.stored)
		return { heading: m.workspace_local_stored_text(), content: document.stored.content };
	return document.lastSave && { heading: m.workspace_local_last_save(), content: document.lastSave.content };
});
const showsVersions = $derived(session.versionsOf === documentId);

const statusText = $derived.by(() => {
	if (moved.length > 0) return movedText(moved);
	if (document?.fileIsGone) return m.workspace_local_file_gone();
	switch (status) {
		case 'saved':
			return document?.updatedFromFile
				? m.workspace_local_updated_from_file()
				: m.workspace_local_saved({ folder: session.connection?.name ?? '' });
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
		label: m.desk_menu_file(),
		command: 'File',
		items: [
			{
				label: m.desk_menu_save(),
				command: 'Save',
				icon: 'i-lucide-save',
				shortcut: 'Ctrl+S',
				onSelect: () => void document?.save(),
			},
			{
				label: m.desk_explorer_earlier_versions(),
				command: 'Earlier Versions',
				icon: 'i-lucide-history',
				onSelect: () => (session.versionsOf = documentId),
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

$effect(() => {
	if (otherText && isStructured && !StructuredDifference)
		void import('./StructuredDifference.svelte').then(
			(loaded) => {
				StructuredDifference = loaded.default;
			},
			() => undefined,
		);
	if (otherText && !isStructured && !TextDifference)
		void import('./TextDifference.svelte').then(
			(loaded) => {
				TextDifference = loaded.default;
			},
			() => undefined,
		);
});

$effect(() => {
	if (showsVersions && !EarlierVersions)
		void import('./EarlierVersions.svelte').then(
			(loaded) => {
				EarlierVersions = loaded.default;
			},
			() => (session.versionsOf = null),
		);
});

/** A document that was just created waits for its first word. */
$effect(() => {
	if (!Editor || !document?.text || session.typeInto !== documentId) return;
	const field = panel?.querySelector('textarea');
	if (!field) return;
	field.focus();
	session.typeInto = null;
});

async function keepBoth() {
	const copy = document && (await session.keepBoth(document, (name) => m.workspace_local_copy({ name })));
	if (copy) onopen(copy);
}

$effect(() => panelMenus.register(panelId, { menuBar: menus }));
</script>

{#snippet keptText(heading: string, content: string)}
	<details>
		<summary>{heading}</summary>
		<pre>{content}</pre>
	</details>
{/snippet}

{#snippet compared(own: string)}
	{#if otherText && document}
		{@const left = { heading: otherText.heading, text: otherText.content }}
		{@const right = { heading: status === 'conflict' ? m.workspace_local_your_text() : m.workspace_local_stored_text(), text: own }}
		{#if isStructured}
			{#if StructuredDifference}
				<StructuredDifference
					{left}
					{right}
					name={nameOf(document.path)}
					base={status === 'conflict' ? document.text?.stored : undefined}
					onmerge={(merged) => document.resolve({ merged })}
				/>
			{/if}
		{:else if TextDifference}
			<TextDifference {left} {right} />
		{/if}
		{#if session.kinds.get(documentId) !== 'sheet' && ending !== '.csv'}{@render keptText(otherText.heading, otherText.content)}{/if}
	{/if}
{/snippet}

<div class="local-document" bind:this={panel}>
	{#if document?.phase.name === 'refused'}
		{@const { reason, recovered } = document.phase}
		<div class="notice" role="alert">
			<p>{unreadableText(document.path, reason)}</p>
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
			pictureAt: (target) => session.linkedPicture(document, target),
			readPicture: (picture) => session.readPicture(picture),
			takeFiles: (transfer) => session.importPicturesFor(document, transfer),
			onopen,
			previewing,
		}}
		<div class="status" class:needs-room={document.needsAttention || fileIsGone}>
			<span role="status" data-status={status}>{statusText}</span>
			{#if moved.length > 0}
				<Button size="sm" disabled={session.busy} onclick={() => session.followMoved()}>{m.workspace_local_moved_yes()}</Button>
				<Button size="sm" variant="ghost" onclick={() => session.keepMovedApart()}>{m.workspace_local_moved_no()}</Button>
			{:else if fileIsGone}
				<Button size="sm" onclick={() => document.writeAgain(text.content)}>{m.workspace_local_write_again()}</Button>
			{:else if status === 'failed' || status === 'unconfirmed'}
				<Button size="sm" onclick={() => document.retry()}>{m.workspace_local_retry()}</Button>
			{:else if status === 'unsaved'}
				<Button size="sm" variant="outline" onclick={() => document.save()}>{m.workspace_local_save()}</Button>
			{/if}
			{#if ending === '.md' && !isLarge}
				<Button size="sm" variant="ghost" icon="i-lucide-eye" aria-pressed={previewing} onclick={() => (previewing = !previewing)}>
					<span class="max-sm:sr-only">{previewing ? m.showcase_desk_guest_notes_hide_preview() : m.showcase_desk_guest_notes_show_preview()}</span>
				</Button>
			{/if}
		</div>
		{#if status === 'conflict' && document.stored}
			<div class="notice" role="alert">
				<p>{m.workspace_local_conflict()}</p>
				{@render compared(text.content)}
				<div class="choices">
					<Button size="sm" onclick={() => document.resolve('typed')}>{m.workspace_local_keep_typed()}</Button>
					<Button size="sm" variant="outline" onclick={keepBoth}>{m.workspace_local_keep_both()}</Button>
					<Button size="sm" variant="outline" onclick={() => document.resolve('stored')}>{m.workspace_local_use_stored()}</Button>
				</div>
			</div>
		{:else if document.lastSave}
			<div class="notice" role="alert">
				<p>{document.lastSave.interrupted ? m.workspace_local_interrupted() : m.workspace_local_changed_elsewhere()}</p>
				{@render compared(text.content)}
				<div class="choices">
					<Button size="sm" onclick={() => document.settleLastSave('stored')}>{m.workspace_local_keep_stored()}</Button>
					<Button size="sm" variant="outline" onclick={() => document.settleLastSave('last-save')}>{m.workspace_local_use_last_save()}</Button>
				</div>
			</div>
		{/if}
		<div class="editor">
			{#if isLarge}
				<div class="notice">
					<p>{m.workspace_local_large({ size: byteText(document.openedLength, getLocale()) })}</p>
					<Button size="sm" onclick={() => (opensLarge = true)}>{m.workspace_local_large_open()}</Button>
				</div>
			{:else if Editor}
				<Editor {...editing} />
			{/if}
		</div>
	{/if}
</div>

{#if document && showsVersions && EarlierVersions}
	<EarlierVersions {document} {name} onclose={() => (session.versionsOf = null)} />
{/if}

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
		align-items: center;
		gap: var(--spacing-2);
	}

	.choices,
	.needs-room {
		flex-wrap: wrap;
	}

	.status {
		flex: none;
		min-height: 2.5rem;
		padding: 0 var(--spacing-3);
		font-size: var(--text-fluid-xs);
		color: var(--color-muted);
		border-bottom: 1px solid var(--color-border);
	}

	.status:not(.needs-room) {
		height: 2.5rem;
	}

	.status > span {
		flex: 1;
		min-width: 0;
	}

	.status:not(.needs-room) > span {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.notice {
		display: grid;
		flex-shrink: 0;
		justify-items: start;
		max-height: 60%;
		overflow: auto;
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
