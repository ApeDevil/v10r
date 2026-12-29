<!--
@component
Invented allowances of a cloud service that lives in this tab, with two jobs that use them up: a word search and a copy of
a project. The project is a sample. Nothing is sent.
-->
<script lang="ts">
import { Button } from '#lib/components/primitives/button/index.ts';
import { RadioGroup } from '#lib/components/primitives/radio-group/index.ts';
import * as m from '#lib/paraglide/messages.js';
import { type ExampleService, exampleService } from '#lib/workspace/example-service.ts';
import { preferExecutionPolicy, preferredExecutionPolicy } from '#lib/workspace/execution-preference.ts';
import { newDocumentId, newProjectId } from '#lib/workspace/identity.ts';
import type { ResourceUsage } from '#lib/workspace/resource-account.ts';
import type { WorkspaceStorage } from '#lib/workspace/storage.ts';
import { createTabWorkspace } from '#lib/workspace/tab-workspace.ts';
import ProjectTransfer from './ProjectTransfer.svelte';
import WordSearch from './WordSearch.svelte';
import WorkspaceAllowances from './WorkspaceAllowances.svelte';

let { locale }: { locale: string } = $props();

let service = $state.raw<ExampleService | null>(null);
let storage = $state.raw<WorkspaceStorage | null>(null);
let usage = $state.raw<ResourceUsage[]>([]);
let policy = $state.raw(preferredExecutionPolicy());
let copying = $state(false);

async function sampleStorage(): Promise<WorkspaceStorage> {
	const { storage } = createTabWorkspace();
	const project = newProjectId();
	await storage.createProject({ id: project, name: m.showcase_allowances_sample_project() });
	for (const [path, content] of [
		['packing.md', m.showcase_allowances_sample_packing()],
		['route.md', m.showcase_allowances_sample_route()],
		['costs.csv', m.showcase_allowances_sample_costs()],
	])
		await storage.createDocument(project, { id: newDocumentId(), path }, content);
	return storage;
}

$effect(() => {
	void Promise.all([exampleService(), sampleStorage()]).then(([opened, sample]) => {
		service = opened;
		storage = sample;
		void readUsage();
	});
});

async function readUsage() {
	usage = (await service?.usage()) ?? [];
}

const nothingToSave = { unsaved: [], saveAll: async () => undefined, refresh: async () => undefined };
</script>

<div class="demo" data-testid="allowances-demo">
	{#if storage && service}
		<WorkspaceAllowances {usage} {locale} />
		<h3>{m.workspace_controls_computation_heading()}</h3>
		<RadioGroup
			aria-label={m.workspace_controls_computation_heading()}
			bind:value={() => policy.remote, (remote) => (policy = preferExecutionPolicy({ remote: remote === 'ask' ? 'ask' : 'never' }))}
			options={[
				{ value: 'never', label: m.workspace_controls_computation_never(), description: m.workspace_controls_computation_never_text() },
				{ value: 'ask', label: m.workspace_controls_computation_ask(), description: m.workspace_controls_computation_ask_text() },
			]}
		/>
		<h3>{m.workspace_controls_search_heading()}</h3>
		<WordSearch {storage} {policy} {service} {locale} onserviceused={readUsage} />
		{#if copying}
			<ProjectTransfer
				session={nothingToSave}
				here={{ name: m.workspace_backup_tab_title(), storage }}
				{service}
				{locale}
				onservicechanged={readUsage}
				onback={() => (copying = false)}
			/>
		{:else}
			<h3>{m.workspace_controls_transfer_heading()}</h3>
			<p>{m.workspace_controls_service_text()}</p>
			<Button size="sm" variant="outline" onclick={() => (copying = true)}>{m.workspace_controls_transfer_heading()}</Button>
		{/if}
	{/if}
</div>

<style>
	.demo {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: var(--spacing-4);
		font-size: var(--text-fluid-sm);
	}

	.demo > :global(ul),
	.demo > :global(form) {
		align-self: stretch;
	}

	h3,
	p {
		margin: 0;
	}

	h3 {
		font-size: var(--text-fluid-base);
		font-weight: 600;
	}
</style>
