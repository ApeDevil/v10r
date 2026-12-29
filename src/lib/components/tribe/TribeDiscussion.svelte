<script lang="ts">
import { SignInNotice } from '#lib/components/composites/sign-in-notice/index.ts';
import { Button, Textarea } from '#lib/components/primitives/index.ts';
import * as m from '#lib/paraglide/messages.js';
import type { PostControlProps } from '#lib/tribe/action-control.ts';
import { TRIBE_POST_MAX_LENGTH } from '#lib/tribe/discussion.ts';
import type { ActionControl } from './action-controls.ts';
import TribePost from './TribePost.svelte';
import type { TribeConversation } from './tribe-conversation.state.svelte.ts';

interface Props {
	conversation: TribeConversation;
	controls: ActionControl<PostControlProps>[];
}

let { conversation, controls }: Props = $props();

const COUNTDOWN_FROM = 200;
const remaining = $derived(TRIBE_POST_MAX_LENGTH - conversation.draft.length);
const isEmpty = $derived(conversation.posts.length === 0);

let field = $state<HTMLTextAreaElement | null>(null);
let announcement = $state('');

async function post(event: SubmitEvent) {
	event.preventDefault();
	announcement = '';
	if (!conversation.draft.trim() || !(await conversation.post())) return;
	announcement = m.tribe_discussion_posted();
	field?.focus();
}

async function remove(id: string) {
	announcement = '';
	if (!(await conversation.remove(id))) return;
	announcement = m.tribe_discussion_deleted();
	field?.focus();
}
</script>

<section class="discussion" aria-label={m.tribe_discussion_title()}>
	{#if isEmpty}
		<div class="invitation">
			<span class="i-lucide-message-circle-plus" aria-hidden="true"></span>
			<p>{m.tribe_discussion_empty()}</p>
		</div>
	{/if}

	{#if conversation.opening?.viewer}
		<form onsubmit={post}>
			<Textarea
				bind:ref={field}
				bind:value={conversation.draft}
				rows={3}
				maxlength={TRIBE_POST_MAX_LENGTH}
				aria-label={m.tribe_discussion_field()}
				placeholder={isEmpty ? m.tribe_discussion_first_placeholder() : m.tribe_discussion_placeholder()}
			/>
			<div class="send">
				<p aria-live="polite">{remaining <= COUNTDOWN_FROM ? m.tribe_discussion_remaining({ count: remaining }) : ''}</p>
				<Button
					type="submit"
					size="sm"
					icon="i-lucide-send"
					disabled={!conversation.draft.trim()}
					aria-disabled={conversation.isBusy || undefined}
				>
					{m.tribe_discussion_post()}
				</Button>
			</div>
		</form>
	{:else}
		<SignInNotice body={m.tribe_discussion_sign_in_body()} action={m.tribe_discussion_sign_in()} />
	{/if}

	<p class="sr-only" role="status">{announcement}</p>

	{#if !isEmpty}
		<ul>
			{#each conversation.posts as entry (entry.id)}
				<li><TribePost post={entry} {conversation} {controls} onremove={() => remove(entry.id)} /></li>
			{/each}
		</ul>
	{/if}

	{#if conversation.hasOlderPosts}
		<Button
			variant="outline"
			size="sm"
			icon="i-lucide-chevron-down"
			aria-disabled={conversation.isBusy || undefined}
			onclick={conversation.loadOlder}
		>
			{m.tribe_discussion_older()}
		</Button>
	{/if}
</section>

<style>
	.discussion {
		display: flex;
		flex-direction: column;
		gap: var(--spacing-4);
	}

	.invitation {
		display: flex;
		align-items: center;
		gap: var(--spacing-3);
	}

	.invitation span {
		flex-shrink: 0;
		font-size: var(--text-fluid-2xl);
		color: var(--color-primary);
	}

	.send {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--spacing-3);
		margin-top: var(--spacing-3);
	}

	p {
		margin: 0;
	}

	.send p {
		font-size: var(--text-fluid-sm);
		color: var(--color-muted);
	}

	ul {
		display: flex;
		flex-direction: column;
		margin: 0;
		padding: 0;
		list-style: none;
	}

	li {
		padding-block: var(--spacing-4);
		border-top: 1px solid var(--color-border);
	}
</style>
