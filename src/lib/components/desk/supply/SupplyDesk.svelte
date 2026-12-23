<script lang="ts">
import { onMount } from 'svelte';
import { DockLayout, loadDockState } from '#lib/components/desk/index.ts';
import { Button } from '#lib/components/primitives/index.ts';
import { createSupplyLog, type SupplyLog, type SupplyVariant } from '#lib/desk/supply-log.ts';
import { localizeHref } from '#lib/i18n/index.ts';
import { getToast } from '#lib/state/toast.svelte.ts';
import SupplyPanelHost from './SupplyPanelHost.svelte';
import {
	SUPPLY_ACTIVITY_BAR_ITEMS,
	SUPPLY_INITIAL_ROOT,
	SUPPLY_PANEL_DEFINITIONS,
	SUPPLY_PANEL_TYPES,
	SUPPLY_PANELS,
	SUPPLY_TOOLS,
	supplyPanelType,
} from './supply-catalog.ts';
import type { SupplyModules } from './supply-panel.ts';
import { createSupplyProducer } from './supply-producer.ts';
import { createSupplySessions } from './supply-sessions.state.svelte.ts';

interface Props {
	variant: SupplyVariant;
	modules: SupplyModules;
}

let { variant, modules }: Props = $props();

const toast = getToast();
// svelte-ignore state_referenced_locally
const log = createSupplyLog(crypto.randomUUID());
// svelte-ignore state_referenced_locally
const producer = createSupplyProducer(log, variant);
// svelte-ignore state_referenced_locally
const sessions = createSupplySessions(variant);
const layoutKey = `${sessions.prefix}layout`;
const namespace = sessions.prefix.slice(0, -1);

(globalThis as typeof globalThis & { __afsSupplyLog?: SupplyLog }).__afsSupplyLog = log;

for (const type of SUPPLY_PANEL_TYPES) {
	// svelte-ignore state_referenced_locally
	if (!modules.panels[type].evaluatedAtStartup) continue;
	for (const code of [SUPPLY_PANELS[type].code, ...SUPPLY_PANELS[type].dependencies]) producer.markEvaluated(code);
}
for (const tool of Object.values(SUPPLY_TOOLS)) {
	// svelte-ignore state_referenced_locally
	if (!modules.tools[tool.name].evaluatedAtStartup) continue;
	for (const code of [tool.code, ...tool.dependencies]) producer.markEvaluated(code);
}

const catalogUnit = { kind: 'catalog', id: 'catalog', parent: 'shell' } as const;
for (const type of SUPPLY_PANEL_TYPES) {
	const entry = SUPPLY_PANELS[type];
	producer.emit({ kind: 'panel', id: `panel:${type}`, parent: 'catalog' }, 'declared', {
		label: entry.definition.label,
		discoverableVia: ['activity-bar', 'drawer'],
		modules: [entry.code, ...entry.dependencies],
	});
}
for (const tool of Object.values(SUPPLY_TOOLS)) {
	producer.emit({ kind: 'tool', id: `tool:${tool.name}`, parent: `panel:${tool.panel}` }, 'declared', {
		label: tool.label,
		discoverableVia: ['menu', 'toolbar'],
		modules: [tool.code, ...tool.dependencies],
	});
}

const restoredTree = loadDockState(layoutKey);
if (restoredTree) {
	for (const id of Object.keys(restoredTree.panels)) producer.expectTrigger(id, 'restore', 'reload');
}

onMount(() => {
	producer.emit({ kind: 'shell', id: 'shell', parent: null }, 'mounted', { registered: ['dock', 'bus', 'menus'] });
	producer.emit(catalogUnit, 'mounted', { registered: ['activity-bar', 'menus'] });
});

function resetDemo() {
	sessions.reset();
	location.reload();
}
</script>

<main class="p-4">
<h1 class="text-fluid-2xl font-bold">Desk supply: {variant}</h1>
<p class="text-fluid-sm text-muted mb-2">
	{variant === 'eager'
		? 'Every panel and tool arrives with the page, as the Desk does today.'
		: 'The dock and its catalog arrive with the page; each panel and tool arrives on its first use.'}
	Open Budget sheet or Notes from the activity bar. Edits stay in this browser under the demo's own keys.
</p>
<div class="flex flex-wrap items-center justify-between gap-2 mb-2">
	<a href={localizeHref(`/showcases/supply/desk/${variant === 'eager' ? 'adaptive' : 'eager'}`)}>
		Compare with {variant === 'eager' ? 'adaptive' : 'eager'} supply
	</a>
	<Button size="sm" variant="outline" onclick={resetDemo}>Reset demo data</Button>
</div>
<div class="flex border rounded-md overflow-hidden" style="height: min(42rem, 75svh); min-height: 24rem">
	<DockLayout
		initialRoot={SUPPLY_INITIAL_ROOT}
		initialPanels={SUPPLY_PANEL_DEFINITIONS}
		activityBarItems={SUPPLY_ACTIVITY_BAR_ITEMS}
		persist={layoutKey}
		storageNamespace={namespace}
		mobileChrome="bar"
		onPanelClosed={(panel, restore) => {
			const type = supplyPanelType(panel.id);
			if (type) producer.emit({ kind: 'panel', id: `panel:${type}:${panel.id}`, parent: `panel:${type}` }, 'closed', { state: 'kept', undoable: true });
			toast?.show({
				type: 'info',
				message: `Closed ${panel.label}`,
				duration: 6000,
				action: {
					label: 'Undo',
					onclick: () => {
						producer.expectTrigger(panel.id, 'undo', 'toast');
						restore();
					},
				},
			});
		}}
		class="flex-1 min-h-0"
	>
		{#snippet panelContent(panelId)}
			{@const type = supplyPanelType(panelId)}
			{#if type}
				<SupplyPanelHost {panelId} {type} {producer} {sessions} {modules} />
			{/if}
		{/snippet}
	</DockLayout>
</div>
</main>

