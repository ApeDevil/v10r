<script lang="ts">
/**
 * Theme toggle for unauthenticated users.
 * Cycles through light → dark.
 * Dual-mode: icon-only in rail, labeled when expanded.
 */

import { getSidebar } from '#lib/state/sidebar.svelte.ts';
import { getTheme } from '#lib/state/theme.svelte.ts';
import { cn } from '#lib/utils/cn.ts';
import SidebarAction from './SidebarAction.svelte';

interface Props {
	forceExpanded?: boolean;
	class?: string;
}

let { forceExpanded = false, class: className }: Props = $props();

const sidebar = getSidebar();
const theme = getTheme();

const isExpanded = $derived(forceExpanded || sidebar.expanded);

type ToggleMode = 'light' | 'dark';

const icons: Record<ToggleMode, string> = {
	light: 'i-lucide-sun',
	dark: 'i-lucide-moon',
};
const labels: Record<ToggleMode, string> = {
	light: 'Light',
	dark: 'Dark',
};

/** Display mode: resolve 'system' to the actual light/dark value */
const displayMode: ToggleMode = $derived(theme.resolvedMode === 'dark' ? 'dark' : 'light');

function cycle(e: MouseEvent) {
	e.stopPropagation();
	theme.setMode(displayMode === 'light' ? 'dark' : 'light');
}
</script>

<div class={cn('flex flex-col gap-1 px-2', className)}>
	<SidebarAction
		expanded={isExpanded}
		label={`Theme: ${labels[displayMode]}`}
		text={labels[displayMode]}
		icon={icons[displayMode]}
		onclick={cycle}
	/>
</div>
