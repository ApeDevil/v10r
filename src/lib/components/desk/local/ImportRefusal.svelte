<!--
@component
What an import left out: one line for all of it, and on request the names with what helps.
-->
<script lang="ts">
import * as m from '#lib/paraglide/messages.js';
import { notImportedText, refusedGroups } from './local-messages.ts';
import type { NotImportedFile } from './local-workspace-session.svelte.ts';

const MAX_NAMES_SHOWN = 20;

let { files }: { files: readonly NotImportedFile[] } = $props();
</script>

<details>
	<summary>{notImportedText(files)} <span class="more">{m.workspace_local_details()}</span></summary>
	{#each refusedGroups(files) as { advice, names }}
		<p>{names.slice(0, MAX_NAMES_SHOWN).join(', ')}{names.length > MAX_NAMES_SHOWN ? ' …' : ''}</p>
		<p>{advice}</p>
	{/each}
</details>

<style>
	summary {
		cursor: pointer;
	}

	.more {
		text-decoration: underline;
	}

	p {
		margin: var(--spacing-2) 0 0;
	}
</style>
