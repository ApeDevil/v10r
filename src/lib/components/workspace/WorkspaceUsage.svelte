<!--
@component
How much space each project takes and which files are large. It measures when asked, reads names and sizes only, and has no
way to open, change or delete a file.
-->
<script lang="ts">
import { Button } from '#lib/components/primitives/button/index.ts';
import { byteText } from '#lib/i18n/byte-text.ts';
import * as m from '#lib/paraglide/messages.js';
import type { WorkspaceStorage } from '#lib/workspace/storage.ts';
import { LARGE_FILE_BYTES, measureWorkspace, type WorkspaceSizes } from '#lib/workspace/workspace-sizes.ts';

let { storage, locale }: { storage: WorkspaceStorage; locale: string } = $props();

let measured = $state.raw<{ of: WorkspaceStorage; sizes: WorkspaceSizes | null } | null>(null);
let measuring = $state(false);

/** Sizes of a workspace that was left are not shown for the next one. */
const shown = $derived(measured?.of === storage ? measured : null);
const size = (bytes: number) => byteText(bytes, locale);

async function measure() {
	const of = storage;
	measuring = true;
	const answer = await measureWorkspace(of).catch(() => null);
	measuring = false;
	measured = { of, sizes: answer?.status === 'measured' ? answer : null };
}
</script>

<p role="status">
	{#if measuring}
		{m.workspace_controls_measuring()}
	{:else if !shown}
		{m.workspace_controls_not_measured()}
	{:else if !shown.sizes}
		{m.workspace_controls_measure_failed()}
	{:else}
		{m.workspace_controls_total({ size: size(shown.sizes.bytes) })}
	{/if}
</p>
<Button size="sm" variant="outline" disabled={measuring} onclick={measure}>
	{shown ? m.workspace_controls_measure_again() : m.workspace_controls_measure()}
</Button>

{#if shown?.sizes}
	{@const { projects, projectsNotMeasured, largeFiles, largeFilesFound } = shown.sizes}
	{#if projectsNotMeasured > 0}<p>{m.workspace_controls_projects_not_measured({ count: projectsNotMeasured })}</p>{/if}
	<ul>
		{#each projects as project (project.id)}
			<li>
				<span class="name"><strong>{project.name}</strong> {size(project.bytes + project.helperBytes)}</span>
				<span class="note">
					{m.workspace_controls_project_use({
						documents: project.documents,
						assets: project.assets,
						unlisted: project.unlisted,
						earlier: size(project.helperBytes),
					})}
				</span>
			</li>
		{/each}
	</ul>

	<h4>{m.workspace_controls_large_heading({ size: size(LARGE_FILE_BYTES) })}</h4>
	{#if largeFiles.length === 0}
		<p>{m.workspace_controls_large_none()}</p>
	{:else}
		<p>{m.workspace_controls_large_text()}</p>
		<ol>
			{#each largeFiles as file (`${file.project}/${file.path}`)}
				<li>
					<span class="name"><strong>{file.path}</strong> {size(file.bytes)}</span>
					<span class="note">
						{file.projectName}
						{#if !file.opensHere}· {m.workspace_controls_large_not_opened()}{/if}
						{#if !file.inBackups}· {m.workspace_controls_large_not_in_backups()}{/if}
					</span>
				</li>
			{/each}
		</ol>
		{#if largeFilesFound > largeFiles.length}
			<p>{m.workspace_controls_large_more({ count: largeFilesFound - largeFiles.length })}</p>
		{/if}
	{/if}
{/if}

<style>
	p,
	h4,
	ul,
	ol {
		margin: 0;
		padding: 0;
	}

	h4 {
		font-size: var(--text-fluid-sm);
		font-weight: 600;
		color: var(--color-fg);
	}

	li {
		display: flex;
		flex-direction: column;
		padding: var(--spacing-1) 0;
	}

	.name {
		overflow-wrap: anywhere;
	}

	.note {
		font-size: var(--text-fluid-xs);
		color: var(--color-muted);
		overflow-wrap: anywhere;
	}
</style>
