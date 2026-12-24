<script lang="ts">
/**
 * The sidebar's account control: a log-in link for a visitor, the account menu for a signed-in
 * reader. Shows an icon in rail mode, name and address when expanded.
 *
 * Both instances ('rail', 'drawer') are always mounted; CSS decides which shell is visible, so the
 * prop, not a MediaQuery, discriminates.
 */

import { localizeHref } from '#lib/i18n/index.ts';
import * as m from '#lib/paraglide/messages.js';
import { getToast } from '#lib/state/toast.svelte.ts';
import { cn } from '#lib/utils/cn.ts';
import { page } from '$app/state';
import { offerReload } from './offer-reload.ts';

interface User {
	id: string;
	name: string;
	email: string;
	avatarUrl?: string;
}

interface Props {
	user: User | null;
	variant: 'drawer' | 'rail';
	forceExpanded?: boolean;
	class?: string;
}

let { user, variant, forceExpanded = false, class: className }: Props = $props();

const toast = getToast();

let AccountMenu: typeof import('./AccountMenu.svelte').default | null = $state(null);
let standIn: HTMLButtonElement | null = $state(null);
let focused = false;
let pressed = false;

function takeOver() {
	const left = { focused, pressed };
	focused = false;
	pressed = false;
	return left;
}

function loadAccountMenu(): void {
	if (AccountMenu) return;
	import('./AccountMenu.svelte').then(
		(mod) => {
			focused = standIn !== null && standIn === document.activeElement;
			AccountMenu = mod.default;
		},
		() => {
			if (!pressed) return;
			pressed = false;
			offerReload(toast, m.shell_user_menu());
		},
	);
}

const signedIn = $derived(user !== null);
$effect(() => {
	if (signedIn) loadAccountMenu();
});

const triggerLabel = $derived(
	forceExpanded || !user ? m.shell_user_menu() : m.shell_user_menu_for({ name: user.name }),
);
const triggerClass = $derived(
	cn(
		'flex items-center bg-transparent rounded-md text-fg cursor-pointer',
		'transition-all duration-fast hover:bg-fg-alpha focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2',
		'motion-reduce:transition-none data-[state=open]:bg-fg-alpha',
		forceExpanded ? 'gap-3 p-3 w-full border border-border' : 'justify-center border-none rail-item',
	),
);
</script>

<div class={cn('relative', className)}>
	{#if user}
		{#snippet triggerFace()}
			<span class="i-lucide-user text-icon-md shrink-0" ></span>

			{#if forceExpanded}
				<div class="user-info">
					<span class="text-sm font-semibold text-fg whitespace-nowrap overflow-hidden text-ellipsis">{user.name}</span>
					<span class="text-xs text-muted whitespace-nowrap overflow-hidden text-ellipsis">{user.email}</span>
				</div>

				<span
					class={cn(
						'i-lucide-chevron-up flex-shrink-0 transition-transform duration-fast motion-reduce:transition-none [.data-\\[state\\=open\\]_&]:rotate-180'
					)}
				></span>
			{/if}
		{/snippet}

		{#if AccountMenu}
			<AccountMenu userId={user.id} {variant} {triggerClass} {triggerLabel} {triggerFace} {takeOver} />
		{:else}
			<button
				bind:this={standIn}
				type="button"
				style="min-height: var(--sidebar-item-size)"
				class={triggerClass}
				aria-label={triggerLabel}
				aria-haspopup="menu"
				aria-expanded="false"
				onclick={() => {
					pressed = true;
					loadAccountMenu();
				}}
			>
				{@render triggerFace()}
			</button>
		{/if}
	{:else}
		<a
			href={localizeHref('/auth/login')}
			onclick={(event) => {
				event.currentTarget.search = `?returnTo=${encodeURIComponent(page.url.pathname + page.url.search)}`;
			}}
			class={cn(
				'flex items-center gap-3 p-3 w-full bg-primary rounded-md text-on-primary font-semibold no-underline',
				'transition-colors duration-fast hover:bg-primary-hover focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2',
				'motion-reduce:transition-none',
				!forceExpanded && 'justify-center'
			)}
			aria-label={m.nav_log_in()}
		>
			<span class="i-lucide-key text-xl" ></span>
			{#if forceExpanded}
				<span class="sign-in-label">{m.nav_log_in()}</span>
			{/if}
		</a>
	{/if}
</div>

<style>
	.user-info {
		display: flex;
		flex-direction: column;
		gap: 0.125rem;
		flex: 1;
		text-align: left;
		min-width: 0;
		opacity: 0;
		animation: fadeIn var(--duration-fast) forwards;
	}

	.sign-in-label {
		opacity: 0;
		animation: fadeIn var(--duration-fast) forwards;
	}

	@keyframes fadeIn {
		to {
			opacity: 1;
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.user-info,
		.sign-in-label {
			animation: none;
			opacity: 1;
		}
	}
</style>
