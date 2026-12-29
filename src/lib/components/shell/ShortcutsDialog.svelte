<script lang="ts">
import { Dialog } from '#lib/components/primitives/dialog/index.ts';
import { Kbd } from '#lib/components/primitives/kbd/index.ts';
import { formatShortcut, getShortcutsByCategory, shownShortcut } from '#lib/shortcuts/index.ts';
import { getModals } from '#lib/state/modals.svelte.ts';

const modals = getModals();

// The registry is a plain Map; snapshot it each time the dialog opens so
// shortcuts registered after mount (the desk's, while the desk is up) are listed.
const sections = $derived.by(() => {
	if (!modals.isOpen('shortcuts')) return [];
	const { global, navigation, desk } = getShortcutsByCategory();
	return [
		{ heading: 'Global', shortcuts: global },
		{ heading: 'Navigation', shortcuts: navigation },
		{ heading: 'Desk', shortcuts: desk },
	];
});
</script>

<Dialog
	bind:open={() => modals.isOpen('shortcuts'), (open) => !open && modals.close()}
	title="Keyboard Shortcuts"
	class="!max-w-xl"
>
	{#each sections as { heading, shortcuts } (heading)}
		{#if shortcuts.length > 0}
			<section class="flex flex-col gap-3">
				<h3 class="text-sm font-semibold uppercase tracking-wider text-muted m-0">{heading}</h3>
				<dl class="grid gap-2 m-0">
					{#each shortcuts as shortcut}
						<div class="flex items-center justify-between gap-4 p-2 rounded-sm transition-bg duration-normal hover:bg-fg-alpha motion-reduce:transition-none">
							<dt class="flex-1 m-0 font-normal text-fg">{shortcut.description}</dt>
							<dd class="m-0">
								<Kbd keys={shownShortcut(formatShortcut(shortcut.keys))} size="md" />
							</dd>
						</div>
					{/each}
				</dl>
			</section>
		{/if}
	{/each}
</Dialog>
