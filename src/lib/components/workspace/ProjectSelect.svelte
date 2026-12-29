<!--
@component
Chooses one of the projects a storage can read, or all of them when `allLabel` is given.
-->
<script lang="ts">
import { RadioGroup } from '#lib/components/primitives/radio-group/index.ts';
import * as m from '#lib/paraglide/messages.js';
import type { WorkspaceStorage } from '#lib/workspace/storage.ts';

interface Props {
	storage: Pick<WorkspaceStorage, 'projects'>;
	/** The identity of a project, `all`, or empty while there is none. */
	value: string;
	label: string;
	allLabel?: string;
	disabled?: boolean;
}

let { storage, value = $bindable(), label, allLabel, disabled = false }: Props = $props();

let projects = $state.raw<{ value: string; label: string }[] | null>(null);
const options = $derived([...(allLabel ? [{ value: 'all', label: allLabel }] : []), ...(projects ?? [])]);

$effect(() => {
	let wanted = true;
	void storage.projects().then((answer) => {
		if (!wanted) return;
		const listed = answer.status === 'done' ? answer.value : [];
		projects = listed.flatMap((project) =>
			project.state === 'ready' ? [{ value: project.id, label: project.name }] : [],
		);
		if (!options.some((option) => option.value === value)) value = options[0]?.value ?? '';
	});
	return () => {
		wanted = false;
	};
});
</script>

{#if projects && options.length === 0}
	<p>{m.workspace_controls_no_project()}</p>
{:else}
	<RadioGroup legend={label} {options} {disabled} bind:value class="max-h-60 overflow-y-auto" />
{/if}

<style>
	p {
		margin: 0;
	}
</style>
