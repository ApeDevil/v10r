<script lang="ts">
import * as m from '#lib/paraglide/messages.js';
/**
 * Dice roll button for shuffling the site's style.
 * Dual-mode: icon-only in rail, labeled when expanded.
 * Renders through SidebarAction, the sidebar's one action button.
 */

import { getSidebar } from '#lib/state/sidebar.svelte.ts';
import { getStyle } from '#lib/state/style.svelte.ts';
import { getToast } from '#lib/state/toast.svelte.ts';
import { cn } from '#lib/utils/cn.ts';
import SidebarAction from './SidebarAction.svelte';

interface Props {
	forceExpanded?: boolean;
	class?: string;
}

let { forceExpanded = false, class: className }: Props = $props();

const sidebar = getSidebar();
const style = getStyle();
const toast = getToast();

const isExpanded = $derived(forceExpanded || sidebar.expanded);
</script>

<div class={cn('flex flex-col gap-1 px-2', className)}>
	<SidebarAction
		expanded={isExpanded}
		label="{m.shell_shuffle_style()} (Ctrl+Shift+R)"
		text={m.shell_shuffle_style()}
		tooltip={m.shell_shuffle_style()}
		icon={cn('i-lucide-dices', style.rolling && 'animate-spin')}
		disabled={style.rolling}
		onclick={() => style.roll(toast)}
	/>
</div>
