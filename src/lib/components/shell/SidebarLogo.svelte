<script lang="ts">
/**
 * Logo/branding for sidebar.
 * Rail mode: "v10r" (collapsed)
 * Expanded mode: "velociraptor"
 */

import { getSidebar } from '#lib/state/sidebar.svelte.ts';
import { cn } from '#lib/utils/cn.ts';

interface Props {
	forceExpanded?: boolean; // Force expanded mode (for drawer)
	class?: string;
}

let { forceExpanded = false, class: className }: Props = $props();

const sidebar = getSidebar();

const showText = $derived(forceExpanded || sidebar.expanded);
</script>

<div style:min-height="var(--sidebar-item-size)" class={cn('flex items-center relative', showText ? 'px-3' : 'justify-center rail-item', className)}>
	<span
		class={cn('logo-short font-bold text-fg transition-opacity duration-fast motion-reduce:transition-none', showText ? 'opacity-0' : 'opacity-100')}
		style="font-size: calc(var(--sidebar-icon-size) * 0.7)"
		aria-hidden={showText}
	>v10r</span>
	<span
		class={cn('logo-full font-bold text-base text-fg whitespace-nowrap absolute left-3', showText ? 'logo-visible' : 'logo-hidden')}
		aria-hidden={!showText}
	>Velociraptor</span>
</div>

<style>
	/* "Velociraptor" overlays "v10r" — same vertical position, no DOM swap */
	.logo-full {
		transition: opacity var(--duration-fast);
	}

	.logo-hidden {
		opacity: 0;
		pointer-events: none;
	}

	.logo-visible {
		opacity: 1;
	}

	@media (prefers-reduced-motion: reduce) {
		.logo-full {
			transition: none;
		}
	}
</style>
