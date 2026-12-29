<script lang="ts">
import { Dialog as DialogPrimitive } from 'bits-ui';
import type { Snippet } from 'svelte';
import { getLayerScope, layerStack } from '#lib/state/layer-stack.svelte.ts';
import { useSurface } from '#lib/styles/elevation.ts';
import { cn } from '#lib/utils/cn.ts';

interface Props {
	open: boolean;
	title?: string;
	description?: string;
	children?: Snippet;
	class?: string;
	/** Nothing of it is on the screen any more, and it holds the focus no longer. */
	onclosed?: () => void;
}

let { open = $bindable(false), title, description, children, class: className, onclosed }: Props = $props();

// Relative elevation: one rung above the surface this dialog was opened from (its scrim
// carries the separation from the page, so the resolved tone need not be the extreme).
const s = useSurface();

const layerId = $props.id();
const ownerScope = getLayerScope();
$effect(() => {
	if (open) {
		layerStack.push(layerId, ownerScope);
		return () => layerStack.pop(layerId);
	}
});
</script>

<DialogPrimitive.Root bind:open onOpenChangeComplete={(shown) => shown || onclosed?.()}>
	<DialogPrimitive.Portal>
		<DialogPrimitive.Overlay
			class="fixed inset-0 z-overlay bg-scrim backdrop-blur-sm data-[state=open]:animate-in data-[state=closed]:animate-out"
		/>
		<DialogPrimitive.Content
			{...s.attrs}
			class={cn(
				'fixed left-1/2 top-1/2 z-modal -translate-x-1/2 -translate-y-1/2',
				'w-[calc(100vw-2rem)] max-w-md rounded-lg border p-6',
				'max-h-[calc(100dvh-2rem)] overflow-y-auto',
				'data-[state=open]:animate-in data-[state=closed]:animate-out',
				className
			)}
		>
			<div class="flex flex-col gap-4">
				{#if title}
					<DialogPrimitive.Title class="text-fluid-lg font-semibold text-fg">
						{title}
					</DialogPrimitive.Title>
				{/if}

				{#if description}
					<DialogPrimitive.Description class="text-fluid-sm text-muted">
						{description}
					</DialogPrimitive.Description>
				{/if}

				{#if children}
					{@render children()}
				{/if}
			</div>

			<DialogPrimitive.Close
				class="absolute right-2 top-2 p-2 rounded-sm opacity-70 hover:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
			>
				<span class="i-lucide-x block h-4 w-4"></span>
				<span class="sr-only">Close</span>
			</DialogPrimitive.Close>
		</DialogPrimitive.Content>
	</DialogPrimitive.Portal>
</DialogPrimitive.Root>
