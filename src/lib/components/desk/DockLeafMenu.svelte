<script lang="ts">
import { DropdownMenu as DropdownMenuPrimitive } from 'bits-ui';
import { trackCommand } from '#lib/analytics/telemetry.ts';
import {
	dropdownMenuContentVariants,
	dropdownMenuItemVariants,
	dropdownMenuSeparatorVariants,
} from '#lib/components/composites/dropdown-menu/dropdown-menu.ts';
import type { MenuBarItem, MenuBarMenu } from '#lib/components/composites/menu-bar/types.ts';
import * as m from '#lib/paraglide/messages.js';
import { shownShortcut } from '#lib/shortcuts/index.ts';
import { elevationAttr, useSurface } from '#lib/styles/elevation.ts';
import { cn } from '#lib/utils/cn.ts';
import { commandName } from './compose-menus';

interface Props {
	menus: MenuBarMenu[];
}

let { menus }: Props = $props();

// Relative elevation — the menu sits one rung above its trigger's plane; the sub-menu is one
// rung above the menu (never a skip).
const s = useSurface();

// The one dispatch site for this projection — the command_invoked evidence
// (consent-gated, label only) is recorded here, beside the action, never inside it.
function run(menu: MenuBarMenu, item: MenuBarItem) {
	if (!item.onSelect) return;
	trackCommand('menu', commandName(menu, item));
	item.onSelect();
}
</script>

<DropdownMenuPrimitive.Root>
	<DropdownMenuPrimitive.Trigger class="dock-leaf-menu-trigger" aria-label={m.desk_menu_panel_commands()}>
		<span class="i-lucide-ellipsis-vertical"></span>
	</DropdownMenuPrimitive.Trigger>

	<DropdownMenuPrimitive.Portal>
		<DropdownMenuPrimitive.Content
			{...s.attrs}
			class={dropdownMenuContentVariants()}
			sideOffset={4}
			collisionPadding={8}
			align="end"
		>
			{#each menus as menu, mi (menu.label)}
				<DropdownMenuPrimitive.Sub>
					<DropdownMenuPrimitive.SubTrigger class={cn(dropdownMenuItemVariants(), 'dock-leaf-sub-trigger')}>
						<span>{menu.label}</span>
						<span class="i-lucide-chevron-right h-3.5 w-3.5 ml-auto"></span>
					</DropdownMenuPrimitive.SubTrigger>

					<DropdownMenuPrimitive.SubContent
						data-elevation={elevationAttr(s.depth + 1)}
						class={dropdownMenuContentVariants()}
						sideOffset={2}
						collisionPadding={8}
					>
						{#each menu.items as item}
							{#if item.type === 'separator'}
								<DropdownMenuPrimitive.Separator class={dropdownMenuSeparatorVariants()} />
							{:else if item.type === 'checkbox'}
								<DropdownMenuPrimitive.CheckboxItem
									checked={item.checked ?? false}
									disabled={item.disabled}
									class={dropdownMenuItemVariants()}
									onclick={() => run(menu, item)}
								>
									{#if item.icon}
										<span class={cn(item.icon, 'h-3.5 w-3.5')}></span>
									{/if}
									<span>{item.label}</span>
									{#if item.shortcut}
										<span class="dock-leaf-menu-shortcut">{shownShortcut(item.shortcut)}</span>
									{/if}
								</DropdownMenuPrimitive.CheckboxItem>
							{:else}
								<DropdownMenuPrimitive.Item
									disabled={item.disabled}
									class={cn(dropdownMenuItemVariants(), item.destructive && 'dock-menu-item-destructive')}
									onclick={() => run(menu, item)}
								>
									{#if item.icon}
										<span class={cn(item.icon, 'h-3.5 w-3.5')}></span>
									{/if}
									<span>{item.label}</span>
									{#if item.shortcut}
										<span class="dock-leaf-menu-shortcut">{shownShortcut(item.shortcut)}</span>
									{/if}
								</DropdownMenuPrimitive.Item>
							{/if}
						{/each}
					</DropdownMenuPrimitive.SubContent>
				</DropdownMenuPrimitive.Sub>

				{#if mi < menus.length - 1}
					<DropdownMenuPrimitive.Separator class={dropdownMenuSeparatorVariants()} />
				{/if}
			{/each}
		</DropdownMenuPrimitive.Content>
	</DropdownMenuPrimitive.Portal>
</DropdownMenuPrimitive.Root>

<style>
	/* 24px hit target (WCAG 2.5.8 AA floor) — the glyph stays small, the
	   padding carries the target so the tab bar's visual density holds. */
	:global(.dock-leaf-menu-trigger) {
		display: flex;
		align-items: center;
		justify-content: center;
		width: 24px;
		height: 24px;
		border-radius: var(--radius-sm);
		color: var(--color-muted);
		background: transparent;
		border: none;
		cursor: pointer;
		opacity: 0.6;
		font-size: 12px;
	}

	:global(.dock-menu-item-destructive) {
		color: var(--color-error);
	}

	:global(.dock-menu-item-destructive [class^='i-']),
	:global(.dock-menu-item-destructive [class*=' i-']) {
		color: var(--color-error);
	}

	:global(.dock-leaf-menu-trigger:hover) {
		opacity: 1;
		color: var(--color-fg);
		background: color-mix(in srgb, var(--color-fg) 15%, transparent);
	}

	:global(.dock-leaf-menu-trigger:focus-visible) {
		outline: 2px solid var(--color-primary);
		outline-offset: -2px;
	}

	.dock-leaf-menu-shortcut {
		margin-left: auto;
		font-size: 0.675rem;
		color: var(--color-muted);
		letter-spacing: 0.02em;
	}

	/* UnoCSS can't do opacity modifiers with CSS variable colors */
	:global([data-dropdown-menu-content] [data-highlighted]) {
		background-color: color-mix(in srgb, var(--color-muted) 10%, transparent);
	}

	:global(.dock-leaf-sub-trigger) {
		justify-content: space-between;
	}
</style>
