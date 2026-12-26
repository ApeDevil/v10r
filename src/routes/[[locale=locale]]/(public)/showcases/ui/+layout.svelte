<script lang="ts">
import type { Snippet } from 'svelte';
import { ShowcaseLayout } from '#lib/components/composites/index.ts';
import { IconButton } from '#lib/components/primitives/index.ts';
import { getTheme } from '#lib/state/theme.svelte.ts';

let { children }: { children: Snippet } = $props();
const theme = getTheme();

function toggleTheme() {
	theme.setMode(theme.isDark ? 'light' : 'dark');
}
</script>

<ShowcaseLayout>
	{@render children()}
</ShowcaseLayout>

<IconButton
	variant="solid"
	class="showcase-theme-fab"
	icon={theme.isDark ? 'i-lucide-sun' : 'i-lucide-moon'}
	label="Toggle theme"
	title="Toggle theme"
	onclick={toggleTheme}
/>

<style>
	:global(.showcase-theme-fab) {
		position: fixed;
		bottom: var(--spacing-8);
		left: var(--spacing-4);
		z-index: var(--z-fab);
		width: var(--spacing-8);
		height: var(--spacing-8);
		display: flex;
		align-items: center;
		justify-content: center;
		background: var(--color-primary);
		color: var(--color-bg);
		border: none;
		border-radius: var(--radius-full);
		box-shadow: var(--shadow-lg);
		cursor: pointer;
		transition: all var(--duration-fast);
	}

	:global(.showcase-theme-fab:hover) {
		transform: scale(1.1);
		box-shadow: var(--shadow-xl);
	}

	:global(.showcase-theme-fab:active) {
		transform: scale(0.95);
	}

	:global(.showcase-theme-fab:focus-visible) {
		outline: 2px solid var(--color-primary);
		outline-offset: 2px;
	}

	@media (min-width: 768px) {
		:global(.showcase-theme-fab) {
			right: var(--spacing-7);
			bottom: var(--spacing-7);
			left: auto;
			width: 56px;
			height: 56px;
		}
	}
</style>
