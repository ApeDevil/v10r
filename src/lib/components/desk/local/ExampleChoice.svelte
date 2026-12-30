<!--
@component
Offers the ready-made projects. Each becomes a project of ordinary files that a person changes or deletes.
-->
<script lang="ts">
import { Button } from '#lib/components/primitives/index.ts';
import * as m from '#lib/paraglide/messages.js';
import { localWorkspaceSession } from './local-workspace-session.svelte.ts';

type ExampleName = 'trip' | 'budget' | 'novel';

const LABELS: Record<ExampleName, () => string> = {
	trip: m.workspace_local_example_trip,
	budget: m.workspace_local_example_budget,
	novel: m.workspace_local_example_novel,
};

let { onstarted }: { onstarted: () => void } = $props();

const session = localWorkspaceSession();
let unloadable = $state(false);

async function start(name: ExampleName) {
	unloadable = false;
	const example = await import('./examples/load-example.ts')
		.then(({ loadExample }) => loadExample(name))
		.catch(() => null);
	if (!example) {
		unloadable = true;
		return;
	}
	await session.startExample(example);
	onstarted();
}
</script>

<div role="group" aria-label={m.workspace_local_examples()}>
	<p>{m.workspace_local_examples()}</p>
	{#each Object.entries(LABELS) as [name, label] (name)}
		<Button size="sm" variant="outline" disabled={session.busy} onclick={() => start(name as ExampleName)}>{label()}</Button>
	{/each}
	{#if unloadable}<p role="alert">{m.workspace_local_example_unloadable()}</p>{/if}
</div>

<style>
	div {
		display: flex;
		flex-wrap: wrap;
		gap: var(--spacing-1) var(--spacing-2);
		padding: var(--spacing-1) var(--spacing-3);
	}

	p {
		flex: 1 0 100%;
		margin: 0;
		font-size: var(--text-fluid-xs);
		color: var(--color-muted);
	}
</style>
