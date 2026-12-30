<script lang="ts">
import { ConfirmDialog } from '#lib/components/composites/confirm-dialog/index.ts';
import { Badge, Button, Textarea } from '#lib/components/primitives/index.ts';
import { formatDate, formatRelative } from '#lib/i18n/index.ts';
import * as m from '#lib/paraglide/messages.js';
import type { PostControlProps } from '#lib/tribe/action-control.ts';
import { type PublicTribePost, TRIBE_POST_EDIT_WINDOW_MS, TRIBE_POST_MAX_LENGTH } from '#lib/tribe/discussion.ts';
import { page } from '$app/state';
import type { ActionControl } from './action-controls.ts';
import type { TribeConversation } from './tribe-conversation.state.svelte.ts';

interface Props {
	post: PublicTribePost;
	conversation: TribeConversation;
	controls: ActionControl<PostControlProps>[];
	onremove: () => void;
}

let { post, conversation, controls, onremove }: Props = $props();

let editedBody = $state<string | null>(null);
let isConfirmingRemoval = $state(false);
let editButton = $state<HTMLButtonElement | HTMLAnchorElement | null>(null);

const writtenAt = $derived(new Date(post.createdAt));
const canDelete = $derived(post.isOwn && !!conversation.opening?.viewer);
const canEdit = $derived(
	canDelete && post.status === 'visible' && Date.now() - writtenAt.getTime() < TRIBE_POST_EDIT_WINDOW_MS,
);

async function save(event: SubmitEvent) {
	event.preventDefault();
	if (!editedBody?.trim()) return;
	if (await conversation.edit(post.id, editedBody)) closeEditor();
}

function closeEditor() {
	editedBody = null;
	requestAnimationFrame(() => editButton?.focus());
}
</script>

<article aria-label={m.tribe_post_by({ name: post.authorName })}>
	<header>
		<strong>{post.authorName}</strong>
		<time
			datetime={post.createdAt}
			title={formatDate(writtenAt, page.data.locale, { dateStyle: 'medium', timeStyle: 'short' })}
		>
			{formatRelative(writtenAt, page.data.locale)}
		</time>
		{#if post.editedAt}<span>{m.tribe_post_edited()}</span>{/if}
		{#if post.status === 'hidden'}
			<Badge variant="warning">{m.tribe_post_hidden()}</Badge>
		{:else if post.status === 'removed'}
			<Badge variant="error">{m.tribe_post_removed()}</Badge>
		{/if}
	</header>

	{#if editedBody !== null}
		<form onsubmit={save}>
			<Textarea
				bind:value={editedBody}
				rows={3}
				maxlength={TRIBE_POST_MAX_LENGTH}
				aria-label={m.tribe_post_edit_field()}
				autofocus
			/>
			<div class="actions">
				<Button type="submit" size="sm" icon="i-lucide-check" disabled={!editedBody.trim()}
					aria-disabled={conversation.isBusy || undefined}>
					{m.tribe_post_save()}
				</Button>
				<Button type="button" variant="ghost" size="sm" icon="i-lucide-x" onclick={closeEditor}>
					{m.tribe_post_cancel()}
				</Button>
			</div>
		</form>
	{:else}
		{#if post.body === null}
			<p class="withheld">{m.tribe_post_withheld()}</p>
		{:else}
			<p class="body">{post.body}</p>
		{/if}
		<div class="actions">
			{#if canEdit}
				<Button
					bind:ref={editButton}
					variant="ghost"
					size="sm"
					icon="i-lucide-pencil"
					onclick={() => (editedBody = post.body)}
				>
					{m.tribe_post_edit()}
				</Button>
			{/if}
			{#if canDelete}
				<Button variant="ghost" size="sm" icon="i-lucide-trash-2" onclick={() => (isConfirmingRemoval = true)}>
					{m.tribe_post_delete()}
				</Button>
			{/if}
			{#each controls as { action, Control } (action)}
				<div data-tribe-action={action}>
					<Control seed={conversation.seed} {post} refresh={conversation.load} />
				</div>
			{/each}
		</div>
	{/if}
</article>

{#if isConfirmingRemoval}
	<ConfirmDialog
		bind:open={isConfirmingRemoval}
		title={m.tribe_post_delete_title()}
		description={m.tribe_post_delete_body()}
		confirmLabel={m.tribe_post_delete()}
		destructive
		oncancel={() => (isConfirmingRemoval = false)}
		onconfirm={() => {
			isConfirmingRemoval = false;
			onremove();
		}}
	/>
{/if}

<style>
	header {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: var(--spacing-1) var(--spacing-3);
		font-size: var(--text-fluid-sm);
		color: var(--color-muted);
	}

	strong {
		color: var(--color-fg);
	}

	p {
		margin: var(--spacing-2) 0 0;
	}

	.body {
		white-space: pre-wrap;
		overflow-wrap: anywhere;
	}

	.withheld {
		color: var(--color-muted);
		font-style: italic;
	}

	form {
		margin-top: var(--spacing-3);
	}

	.actions {
		display: flex;
		flex-wrap: wrap;
		gap: var(--spacing-1);
		margin-top: var(--spacing-2);
	}

	.actions:empty {
		display: none;
	}
</style>
