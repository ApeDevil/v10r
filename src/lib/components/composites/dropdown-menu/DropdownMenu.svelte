<script module lang="ts">
export type DropdownItem =
	| {
			label: string;
			/** CSS icon class (e.g., 'i-lucide-home') */
			icon?: string;
			/** The chosen option of a choice menu: marked by a trailing tick, so labels stay aligned. */
			checked?: boolean;
			href?: string;
			onclick?: () => void;
			separator?: false;
			disabled?: boolean;
	  }
	| {
			separator: true;
			label?: never;
			icon?: never;
			checked?: never;
			href?: never;
			onclick?: never;
			disabled?: never;
	  };
</script>

<script lang="ts">
import { DropdownMenu as DropdownMenuPrimitive } from 'bits-ui';
import type { Snippet } from 'svelte';
import { followHref } from '#lib/nav/follow.ts';
import { useSurface } from '#lib/styles/elevation.ts';
import { cn } from '#lib/utils/cn.ts';
import { dropdownMenuContentVariants, dropdownMenuItemVariants, dropdownMenuSeparatorVariants } from './dropdown-menu';

interface TriggerProps {
	props: Record<string, unknown>;
}

interface Props {
	items: DropdownItem[];
	trigger: Snippet<[TriggerProps]>;
	align?: 'start' | 'center' | 'end';
}

let { items, trigger, align = 'end' }: Props = $props();

// Relative elevation — one rung above the surface that owns the trigger.
const s = useSurface();
</script>

<DropdownMenuPrimitive.Root>
	<DropdownMenuPrimitive.Trigger class="focus-visible:outline-none">
		{#snippet child({ props })}
			{@render trigger({ props })}
		{/snippet}
	</DropdownMenuPrimitive.Trigger>

	<DropdownMenuPrimitive.Portal>
		<DropdownMenuPrimitive.Content
			{...s.attrs}
			class={dropdownMenuContentVariants()}
			sideOffset={8}
			collisionPadding={8}
			{align}
		>
			{#each items as item}
				{#if item.separator}
					<DropdownMenuPrimitive.Separator class={dropdownMenuSeparatorVariants()} />
				{:else}
					<DropdownMenuPrimitive.Item
						disabled={item.disabled}
						class={dropdownMenuItemVariants()}
						onclick={() => {
							if (item.href) {
								void followHref(item.href);
							} else if (item.onclick) {
								item.onclick();
							}
						}}
					>
						{#if item.icon}
							<span class={cn(item.icon, 'h-4 w-4')} aria-hidden="true"></span>
						{/if}
						<span class="flex-1">{item.label}</span>
						{#if item.checked}
							<span class="i-lucide-check h-4 w-4 text-primary" aria-hidden="true"></span>
						{/if}
					</DropdownMenuPrimitive.Item>
				{/if}
			{/each}
		</DropdownMenuPrimitive.Content>
	</DropdownMenuPrimitive.Portal>
</DropdownMenuPrimitive.Root>

<style>
	/* UnoCSS can't extract data-[highlighted]:bg-muted/10 from .ts files (opacity modifier too complex) */
	:global([data-dropdown-menu-content] [role='menuitem'][data-highlighted]) {
		background-color: color-mix(in srgb, var(--color-muted) 10%, transparent);
	}
</style>
