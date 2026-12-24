<script lang="ts">
import { tick } from 'svelte';
import { DockLayout } from '#lib/components/desk/index.ts';
import { Button } from '#lib/components/primitives/index.ts';
import { localizeHref } from '#lib/i18n/index.ts';
import * as m from '#lib/paraglide/messages.js';
import { getToast } from '#lib/state/toast.svelte.ts';
import GuestAssistantPanel from './GuestAssistantPanel.svelte';
import GuestNotesPanel from './GuestNotesPanel.svelte';
import GuestSheetPanel from './GuestSheetPanel.svelte';
import {
	clearGuestDesk,
	GUEST_DESK_NAMESPACE,
	GUEST_LAYOUT_KEY,
	GUEST_LAYOUT_LABELS,
	GUEST_LAYOUT_NAMES,
	GUEST_LAYOUTS,
	GUEST_PANEL_TYPES,
	type GuestLayoutName,
	type GuestPanelType,
	guestActivityBarItems,
	guestPanelDefinitions,
	guestPanelLabel,
	guestPanelType,
} from './guest-desk-catalog.ts';

const toast = getToast();
const panels = guestPanelDefinitions();
const activityBarItems = guestActivityBarItems();

const LAYOUT_ICONS: Record<GuestLayoutName, string> = {
	writing: 'i-lucide-file-text',
	data: 'i-lucide-sheet',
	support: 'i-lucide-message-circle',
};

let layout = $state<GuestLayoutName>('writing');
let generation = $state(0);
let openPanel = $state<GuestPanelType | null>(null);

function chooseLayout(name: GuestLayoutName) {
	localStorage.removeItem(GUEST_LAYOUT_KEY);
	layout = name;
	generation++;
}

async function addPanel(type: GuestPanelType) {
	openPanel = type;
	await tick();
	openPanel = null;
}

function resetDemo() {
	clearGuestDesk(localStorage);
	location.reload();
}
</script>

<div class="guest-desk" data-testid="guest-desk">
	<header class="guest-desk-header">
		<p class="guest-desk-intro text-fluid-sm">{m.showcase_desk_guest_intro()}</p>
		<div class="guest-desk-controls">
			<div class="guest-desk-group" role="group" aria-label={m.showcase_desk_guest_layouts()}>
				<span class="guest-desk-group-label">{m.showcase_desk_guest_layouts()}</span>
				{#each GUEST_LAYOUT_NAMES as name (name)}
					<Button size="sm" variant="outline" aria-pressed={layout === name} onclick={() => chooseLayout(name)}>
						<span class={LAYOUT_ICONS[name]} aria-hidden="true"></span>
						{GUEST_LAYOUT_LABELS[name]()}
					</Button>
				{/each}
			</div>
			<div class="guest-desk-group guest-desk-add" role="group" aria-label={m.showcase_desk_guest_add_panel()}>
				<span class="guest-desk-group-label">{m.showcase_desk_guest_add_panel()}</span>
				{#each GUEST_PANEL_TYPES as type (type)}
					<Button size="sm" variant="outline" onclick={() => addPanel(type)}>
						<span class="i-lucide-plus" aria-hidden="true"></span>
						{guestPanelLabel(type)}
					</Button>
				{/each}
			</div>
			<div class="guest-desk-group">
				<Button size="sm" variant="outline" onclick={resetDemo}>
					<span class="i-lucide-rotate-ccw" aria-hidden="true"></span>
					{m.showcase_desk_guest_reset()}
				</Button>
				<a href={localizeHref('/docs/pattern-library/desk-workspace')}>{m.showcase_desk_guest_pattern()}</a>
			</div>
		</div>
	</header>
	{#key generation}
		<DockLayout
			initialRoot={GUEST_LAYOUTS[layout]}
			initialPanels={panels}
			{activityBarItems}
			persist={GUEST_LAYOUT_KEY}
			storageNamespace={GUEST_DESK_NAMESPACE}
			{openPanel}
			onPanelClosed={(panel, restore) =>
				toast?.show({
					type: 'info',
					message: m.showcase_desk_guest_closed({ panel: panel.label }),
					duration: 6000,
					action: { label: m.showcase_desk_guest_undo(), onclick: restore },
				})}
			class="flex-1 min-h-0"
		>
			{#snippet panelContent(panelId)}
				{@const type = guestPanelType(panelId)}
				{#if type === 'notes'}
					<GuestNotesPanel />
				{:else if type === 'sheet'}
					<GuestSheetPanel />
				{:else if type === 'assistant'}
					<GuestAssistantPanel />
				{/if}
			{/snippet}
		</DockLayout>
	{/key}
</div>

<style>
	.guest-desk {
		display: flex;
		flex-direction: column;
		height: 100%;
		min-height: 0;
	}
	.guest-desk-header {
		display: grid;
		gap: var(--spacing-2);
		padding: var(--spacing-3) var(--spacing-4);
		border-bottom: 1px solid var(--color-border);
	}
	.guest-desk-controls {
		display: flex;
		flex-wrap: wrap;
		gap: var(--spacing-3);
		align-items: center;
	}
	.guest-desk-group {
		display: flex;
		flex-wrap: wrap;
		gap: var(--spacing-2);
		align-items: center;
	}
	.guest-desk-intro {
		margin: 0;
		line-height: 1.5;
	}
	@media (max-width: 640px) {
		.guest-desk-add {
			display: none;
		}
	}
	.guest-desk-group-label {
		font-size: var(--text-sm);
		color: var(--color-muted);
	}
</style>
