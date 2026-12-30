<script lang="ts">
import { type Component, untrack } from 'svelte';
import { MediaQuery } from 'svelte/reactivity';
import { EmptyState } from '#lib/components/composites/empty-state/index.ts';
import { Button, Drawer, Skeleton } from '#lib/components/primitives/index.ts';
import { formatNumber } from '#lib/i18n/index.ts';
import * as m from '#lib/paraglide/messages.js';
import type { TribeAction } from '#lib/tribe/action.ts';
import type { PostControlProps, SeedControlProps } from '#lib/tribe/action-control.ts';
import type { TribeSeed } from '#lib/tribe/seed.ts';
import { page } from '$app/state';
import { type ActionControl, loadActionControls } from './action-controls.ts';
import NoticeBar from './NoticeBar.svelte';
import SeedControls from './SeedControls.svelte';
import TribeDiscussion from './TribeDiscussion.svelte';
import { TribeConversation } from './tribe-conversation.state.svelte.ts';
import { usedTribeFetch } from './tribe-fetch.ts';

interface Props {
	open: boolean;
	seed: TribeSeed;
	actions: readonly TribeAction[];
	label: string;
	onread: (postCount: number) => void;
}

let { open = $bindable(), seed, actions, label, onread }: Props = $props();

const SEED_CONTROLS = import.meta.glob<{ default: Component<SeedControlProps> }>('./*/SeedControl.svelte');
const POST_CONTROLS = import.meta.glob<{ default: Component<PostControlProps> }>('./*/PostControl.svelte');

const isWide = new MediaQuery('(min-width: 768px)', true);
const conversation = new TribeConversation(
	untrack(() => seed),
	usedTribeFetch(),
);

let seedControls = $state.raw<ActionControl<SeedControlProps>[]>([]);
let postControls = $state.raw<ActionControl<PostControlProps>[]>([]);

const summary = $derived(conversation.opening?.summary);
const hasDiscussion = $derived(actions.includes('discussion') && !!conversation.opening?.discussion);

$effect(() => {
	if (open) untrack(() => void conversation.load());
});

$effect(() => {
	if (conversation.opening) onread(summary?.postCount ?? 0);
});

$effect(() => {
	let isCurrent = true;
	void loadActionControls(SEED_CONTROLS, actions).then((loaded) => {
		if (isCurrent) seedControls = loaded;
	});
	void loadActionControls(POST_CONTROLS, actions).then((loaded) => {
		if (isCurrent) postControls = loaded;
	});
	return () => {
		isCurrent = false;
	};
});
</script>

<Drawer
	bind:open
	title={label}
	layerId="tribe"
	side={isWide.current ? 'right' : 'bottom'}
	class={isWide.current ? '!max-w-md' : '!h-[85svh]'}
>
	<div class="tribe" data-testid="tribe" aria-busy={conversation.phase === 'loading'}>
		{#if conversation.phase === 'loading'}
			<p class="sr-only" role="status">{m.tribe_drawer_loading()}</p>
			<Skeleton height="2rem" width="60%" />
			<Skeleton height="5.5rem" />
			<Skeleton height="4rem" />
			<Skeleton height="4rem" />
		{:else if conversation.phase === 'age_restricted'}
			<EmptyState
				icon="i-lucide-lock"
				title={m.tribe_drawer_age_restricted_title()}
				description={m.tribe_drawer_age_restricted_body()}
			/>
		{:else if conversation.phase === 'failed'}
			<EmptyState
				icon="i-lucide-cloud-off"
				title={m.tribe_drawer_failed_title()}
				description={m.tribe_drawer_failed_body()}
			>
				<Button size="sm" icon="i-lucide-rotate-ccw" onclick={conversation.load}>{m.tribe_drawer_retry()}</Button>
			</EmptyState>
		{:else if conversation.opening}
			<NoticeBar notice={conversation.notice} />
			{#if summary}
				<div class="members">
					<p>{m.tribe_drawer_members({ count: formatNumber(summary.memberCount, page.data.locale) })}</p>
					{#if conversation.opening.viewer}
						{@const isMember = conversation.opening.viewer.isMember}
						<Button
							variant="outline"
							size="sm"
							icon={isMember ? 'i-lucide-log-out' : 'i-lucide-user-plus'}
							aria-disabled={conversation.isBusy || undefined}
							onclick={() => conversation.setMembership(!isMember)}
						>
							{isMember ? m.tribe_drawer_leave() : m.tribe_drawer_join()}
						</Button>
					{/if}
				</div>
			{/if}
			<SeedControls controls={seedControls} {seed} {actions} opening={conversation.opening} refresh={conversation.load} />
			{#if hasDiscussion}
				<TribeDiscussion {conversation} controls={postControls} />
			{/if}
		{/if}
	</div>
</Drawer>

<style>
	.tribe {
		display: flex;
		flex-direction: column;
		gap: var(--spacing-5);
	}

	.members {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: var(--spacing-3);
		font-size: var(--text-fluid-sm);
		color: var(--color-muted);
	}

	.members p {
		margin: 0;
	}
</style>
