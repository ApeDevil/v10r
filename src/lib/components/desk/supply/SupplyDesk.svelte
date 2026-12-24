<script lang="ts">
import { type Component, onMount } from 'svelte';
import { DockLayout, loadDockState } from '#lib/components/desk/index.ts';
import { Button } from '#lib/components/primitives/index.ts';
import {
	createSupplyLog,
	type SupplyLog,
	type SupplyRecording,
	type SupplyUnitRef,
	type SupplyVariant,
} from '#lib/desk/supply-log.ts';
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
import { createSupplyLogHistory } from './supply-log-history.ts';
import type { SupplyModules } from './supply-panel.ts';
import { createSupplyProducer } from './supply-producer.ts';
import { createSupplySessions } from './supply-sessions.state.svelte.ts';

interface Props {
	variant: SupplyVariant;
	modules: SupplyModules;
	loadInspector: () => Promise<Component<{ recording: SupplyRecording }>>;
}

let { variant, modules, loadInspector }: Props = $props();

const SCENARIOS = [
	['Cold start', "open this page in a new private window. A page cannot empty the browser's code caches."],
	['Warm reload', 'Reload page. The inspector shows what the browser reused, revalidated or fetched again.'],
	['Same-page reopen', "close a panel's tab, then open it again from the activity bar."],
	['Cleared demo data', 'Reset demo data removes the saved edits and layout of this demo only, then reloads.'],
	[
		'Offline',
		'Simulate offline refuses code this page has not run yet and labels the result simulated. For a real one, switch the network off in the browser.',
	],
] as const;

const toast = getToast();
// svelte-ignore state_referenced_locally
const log = createSupplyLog(crypto.randomUUID());
// svelte-ignore state_referenced_locally
const producer = createSupplyProducer(log, variant);
// svelte-ignore state_referenced_locally
const sessions = createSupplySessions(variant);
// svelte-ignore state_referenced_locally
const history = createSupplyLogHistory(sessions.prefix);
// svelte-ignore state_referenced_locally
const recording: SupplyRecording = { variant, earlier: history.earlier, log };
const clearedBefore = history.earlier.at(-1)?.detail.edit === 'cleared';
const inspectorKey = `${sessions.prefix}inspector-open`;
const shell: SupplyUnitRef = { kind: 'shell', id: 'shell', parent: null };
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

// svelte-ignore state_referenced_locally
for (const part of Object.values(modules.parts)) if (part.evaluatedAtStartup) producer.markEvaluated(part.code);

producer.recordStartup(shell);

const catalogUnit = { kind: 'catalog', id: 'catalog', parent: 'shell' } as const;
for (const type of SUPPLY_PANEL_TYPES) {
	const entry = SUPPLY_PANELS[type];
	producer.emit({ kind: 'panel', id: `panel:${type}`, parent: 'catalog' }, 'declared', {
		label: entry.definition.label,
		discoverableVia: ['activity-bar', 'drawer'],
		modules: [entry.code, ...entry.dependencies, ...(entry.loadedInside ?? [])],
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

let Inspector = $state<Component<{ recording: SupplyRecording }> | null>(null);
let inspectorFailed = $state(false);
let offlineSimulated = $state(false);

async function showInspector() {
	const start = performance.now();
	inspectorFailed = false;
	try {
		Inspector = await loadInspector();
		sessionStorage.setItem(inspectorKey, '1');
	} catch {
		inspectorFailed = true;
	}
	producer.ignoreResourcesSince(start);
}

function hideInspector() {
	Inspector = null;
	sessionStorage.removeItem(inspectorKey);
}

onMount(() => {
	producer.emit(shell, 'mounted', { registered: ['dock', 'bus', 'menus'] });
	const keep = () => history.keep(log);
	window.addEventListener('pagehide', keep);
	const stopKeeping = producer.startWork(shell, 'listener', 'log-history', () =>
		window.removeEventListener('pagehide', keep),
	);
	producer.emit(catalogUnit, 'mounted', { registered: ['activity-bar', 'menus'] });
	if (sessionStorage.getItem(inspectorKey)) void showInspector();
	return () => {
		stopKeeping();
		keep();
	};
});

function simulateOffline() {
	offlineSimulated = !offlineSimulated;
	producer.simulateOffline(offlineSimulated);
}

function resetDemo() {
	sessions.reset();
	for (const type of SUPPLY_PANEL_TYPES) producer.editRecord(shell, type).settle('local-storage', 'cleared');
	location.reload();
}
</script>

<main class="p-4">
<h1 class="text-fluid-2xl font-bold">Desk supply: {variant}</h1>
<p class="text-fluid-sm text-muted mb-2">
	{variant === 'eager'
		? 'Every panel and tool arrives with the page, as the Desk does today.'
		: 'The dock, its catalog and the Notes editor arrive with the page; the sheet, its tool and the Notes preview arrive on first use.'}
	Open Budget sheet or Notes from the activity bar. Edits stay in this browser under the demo's own keys.
	<a href={localizeHref('/showcases/supply')}>Read what the comparison found</a>.
</p>
<div class="flex flex-wrap items-center justify-between gap-2 mb-2">
	<a href={localizeHref(`/showcases/supply/desk/${variant === 'eager' ? 'adaptive' : 'eager'}`)} data-sveltekit-reload>
		Compare with {variant === 'eager' ? 'adaptive' : 'eager'} supply
	</a>
	<div class="flex flex-wrap gap-2" role="group" aria-label="Cache scenarios">
		<Button size="sm" variant="outline" onclick={() => location.reload()}>Reload page</Button>
		<Button size="sm" variant="outline" aria-pressed={offlineSimulated} onclick={simulateOffline}>
			Simulate offline: {offlineSimulated ? 'on' : 'off'}
		</Button>
		<Button size="sm" variant="outline" onclick={resetDemo}>Reset demo data</Button>
	</div>
</div>
{#if clearedBefore}
	<p class="text-fluid-sm mb-2" role="status">Demo data cleared. Code caches untouched.</p>
{/if}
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

<section class="mt-4" aria-labelledby="supply-scenarios">
	<h2 id="supply-scenarios" class="text-fluid-lg font-semibold">Cache scenarios</h2>
	<dl class="text-fluid-sm text-muted grid gap-1 mt-1">
		{#each SCENARIOS as [name, how]}
			<div><dt class="inline font-semibold">{name}:</dt> <dd class="inline">{how}</dd></div>
		{/each}
	</dl>
	<div class="flex flex-wrap items-center gap-2 mt-3">
		{#if Inspector}
			<Button size="sm" variant="outline" onclick={hideInspector}>Hide supply inspector</Button>
		{:else}
			<Button size="sm" onclick={showInspector}>Show supply inspector</Button>
		{/if}
		{#if inspectorFailed}
			<span role="alert">The supply inspector could not load.</span>
		{/if}
	</div>
	{#if Inspector}
		<div class="mt-3"><Inspector {recording} /></div>
	{/if}
</section>
</main>

