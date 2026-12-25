<script lang="ts">
import type { Component } from 'svelte';
import { onDestroy, onMount } from 'svelte';
import type { MenuBarMenu } from '#lib/components/composites/menu-bar/types.ts';
import { getPanelMenus } from '#lib/components/desk/index.ts';
import PanelEmptyState from '#lib/components/desk/PanelEmptyState.svelte';
import { Button } from '#lib/components/primitives/index.ts';
import type { SupplyUnitRef } from '#lib/desk/supply-log.ts';
import {
	panelUnitId,
	SUPPLY_PANELS,
	SUPPLY_TOOLS,
	type SupplyCommand,
	type SupplyPanelType,
	type SupplyToolName,
	toolUnitId,
} from './supply-catalog.ts';
import type { SupplyModules, SupplyPanelProps, SupplyToolProps } from './supply-panel.ts';
import type { SupplyFailure, SupplyProducer } from './supply-producer.ts';
import type { SupplySessions } from './supply-sessions.state.svelte.ts';

interface Props {
	panelId: string;
	type: SupplyPanelType;
	producer: SupplyProducer;
	sessions: SupplySessions;
	modules: SupplyModules;
}

let { panelId, type, producer, sessions, modules }: Props = $props();

// svelte-ignore state_referenced_locally
const entry = SUPPLY_PANELS[type];
// svelte-ignore state_referenced_locally
const unit: SupplyUnitRef = { kind: 'panel', id: panelUnitId(type, panelId), parent: `panel:${type}` };
// svelte-ignore state_referenced_locally
const request = producer.takeTrigger(panelId, { trigger: 'user', via: 'catalog' });
// svelte-ignore state_referenced_locally
const heldEdits = sessions.holds(type);
const requestedAt = performance.now();
// svelte-ignore state_referenced_locally
producer.emit(unit, 'requested', request);

const RELOAD_HINT = 'A reload fetches the current build; saved edits stay in this browser.';

// svelte-ignore state_referenced_locally
let Panel = $state<Component<SupplyPanelProps> | null>(producer.reuse(modules.panels[type]));
let failure = $state<SupplyFailure | null>(null);
let attempt = $state(1);
let command = $state<{ id: string; seq: number } | null>(null);
let host = $state<HTMLElement>();
let mounted = false;
let shown: boolean | null = null;
const stops: Array<() => void> = [];

async function load() {
	failure = null;
	try {
		Panel = await producer.supply(modules.panels[type], unit);
		for (const code of entry.dependencies) producer.markEvaluated(code);
	} catch (error) {
		failure = error as SupplyFailure;
	}
}

function retry() {
	attempt += 1;
	producer.emit(unit, 'retried', { attempt });
	void load();
}

if (!Panel) void load();

$effect(() => {
	if (!Panel || mounted || !host) return;
	mounted = true;
	for (const code of [entry.code, ...entry.dependencies]) producer.acquire(unit, code);
	producer.emit(unit, 'mounted', { registered: ['menus'] });
	if (request.trigger === 'undo' || request.trigger === 'restore') {
		producer.emit(unit, 'restored', {
			from: request.trigger === 'undo' ? 'undo' : 'reload',
			state: heldEdits ? 'session-reused' : 'reloaded',
		});
	}
	watchVisibility(host);
	watchFirstUse(host);
});

function watchVisibility(element: HTMLElement) {
	const report = (visible: boolean) => {
		if (visible === shown) return;
		shown = visible;
		producer.emit(unit, visible ? 'shown' : 'hidden');
	};
	const observer = new ResizeObserver(([observed]) => {
		const box = observed.contentRect;
		report(box.width > 0 && box.height > 0);
	});
	observer.observe(element);
	report(element.offsetWidth > 0 && element.offsetHeight > 0);
	stops.push(producer.startWork(unit, 'observer', 'visibility', () => observer.disconnect()));
}

function watchFirstUse(element: HTMLElement) {
	let stop = () => {};
	const onUse = () => {
		producer.emit(unit, 'first-use', { msSinceRequested: Math.round(performance.now() - requestedAt) });
		stop();
	};
	element.addEventListener('pointerdown', onUse, { capture: true });
	element.addEventListener('keydown', onUse, { capture: true });
	stop = producer.startWork(unit, 'listener', 'first-use', () => {
		element.removeEventListener('pointerdown', onUse, { capture: true });
		element.removeEventListener('keydown', onUse, { capture: true });
	});
	stops.push(() => stop());
}

let toolName = $state<SupplyToolName | null>(null);
let Tool = $state<Component<SupplyToolProps> | null>(null);
let toolFailure = $state<SupplyFailure | null>(null);
let toolUnit: SupplyUnitRef | null = null;
let toolAttempt = $state(1);
let toolMounted = false;

async function loadTool(name: SupplyToolName) {
	if (!toolUnit) return;
	toolFailure = null;
	try {
		Tool = await producer.supply(modules.tools[name], toolUnit);
		for (const code of SUPPLY_TOOLS[name].dependencies) producer.markEvaluated(code);
	} catch (error) {
		toolFailure = error as SupplyFailure;
	}
}

function openTool(name: SupplyToolName, via: string) {
	if (toolName === name) return;
	toolName = name;
	toolUnit = { kind: 'tool', id: toolUnitId(name, panelId), parent: unit.id };
	toolAttempt = 1;
	toolMounted = false;
	producer.emit(toolUnit, 'requested', { trigger: 'user', via });
	Tool = producer.reuse(modules.tools[name]);
	if (!Tool) void loadTool(name);
}

function retryTool() {
	if (!toolName || !toolUnit) return;
	toolAttempt += 1;
	producer.emit(toolUnit, 'retried', { attempt: toolAttempt });
	void loadTool(toolName);
}

$effect(() => {
	if (!Tool || toolMounted || !toolUnit || !toolName) return;
	toolMounted = true;
	const tool = SUPPLY_TOOLS[toolName];
	for (const code of [tool.code, ...tool.dependencies]) producer.acquire(toolUnit, code);
	producer.emit(toolUnit, 'mounted', { registered: [] });
	producer.emit(toolUnit, 'shown');
});

function disposeTool(state: 'kept' | 'discarded') {
	if (!toolName || !toolUnit) return;
	const tool = SUPPLY_TOOLS[toolName];
	const closing = toolUnit;
	producer.emit(closing, 'closed', { state, undoable: false });
	if (toolMounted) for (const code of [tool.code, ...tool.dependencies]) producer.release(closing, code);
	producer.emit(closing, 'disposed', { openWork: producer.openWork(closing) });
	toolName = null;
	Tool = null;
	toolFailure = null;
	toolUnit = null;
	toolMounted = false;
}

function runCommand(cmd: SupplyCommand, via: string) {
	if (cmd.opensTool) {
		openTool(cmd.opensTool, via);
		return;
	}
	command = { id: cmd.id, seq: (command?.seq ?? 0) + 1 };
}

const menus: MenuBarMenu[] = (() => {
	const byMenu = new Map<string, MenuBarMenu>();
	for (const cmd of entry.commands) {
		const menu = byMenu.get(cmd.menu) ?? { label: cmd.menu, items: [] };
		menu.items.push({ label: cmd.label, icon: cmd.icon, onSelect: () => runCommand(cmd, 'menu') });
		byMenu.set(cmd.menu, menu);
	}
	return [...byMenu.values()];
})();

const panelMenus = getPanelMenus();
onMount(() => panelMenus.register(panelId, { menuBar: menus }));

onDestroy(() => {
	disposeTool('kept');
	for (const stop of stops.splice(0)) stop();
	queueMicrotask(() => {
		if (!mounted) return;
		for (const code of [entry.code, ...entry.dependencies]) producer.release(unit, code);
		producer.emit(unit, 'disposed', { openWork: producer.openWork(unit) });
	});
});
</script>

<div class="flex flex-col h-full min-h-0" bind:this={host} data-supply-unit={unit.id}>
	<div class="flex flex-wrap gap-1 px-2 py-1 border-b" role="toolbar" aria-label="{entry.definition.label} commands">
		{#each entry.commands as cmd (cmd.id)}
			<Button size="sm" variant="ghost" class="gap-1.5" onclick={() => runCommand(cmd, 'toolbar')}>
				<span class={cmd.icon} aria-hidden="true"></span>
				{cmd.label}
			</Button>
		{/each}
	</div>
	<div class="relative flex-1 min-h-0 overflow-auto">
		{#if Panel}
			<Panel {panelId} documentKey={type} {unit} {producer} {sessions} {command} parts={modules.parts} />
		{:else if failure}
			<PanelEmptyState icon="i-lucide-triangle-alert" title="Could not load {entry.definition.label}" description={attempt > 1 ? `${failure.reason} ${RELOAD_HINT}` : failure.reason}>
				<Button size="sm" onclick={retry}>Retry</Button>
				{#if attempt > 1}
					<Button size="sm" variant="outline" onclick={() => location.reload()}>Reload page</Button>
				{/if}
			</PanelEmptyState>
		{:else}
			<PanelEmptyState icon={entry.definition.icon} title="Loading {entry.definition.label}…" />
		{/if}
	</div>
	{#if toolName}
		{#if Tool}
			<Tool sheet={sessions.liveSheets.get(type)} onclose={() => disposeTool('kept')} />
		{:else if toolFailure}
			<div class="flex flex-wrap items-center gap-2 p-3 border-t" role="alert">
				<span>Could not load {SUPPLY_TOOLS[toolName].label}: {toolFailure.reason}{toolAttempt > 1 ? ` ${RELOAD_HINT}` : ''}</span>
				<Button size="sm" onclick={retryTool}>Retry</Button>
				{#if toolAttempt > 1}
					<Button size="sm" variant="outline" onclick={() => location.reload()}>Reload page</Button>
				{/if}
				<Button size="sm" variant="ghost" onclick={() => disposeTool('discarded')}>Dismiss</Button>
			</div>
		{:else}
			<div class="flex flex-wrap items-center gap-2 p-3 border-t" role="status">Loading {SUPPLY_TOOLS[toolName].label}…</div>
		{/if}
	{/if}
</div>

