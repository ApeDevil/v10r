<!--
@component
What became of the Word and Excel files of an import, and what stayed behind in them.
-->
<script lang="ts">
import type { OfficeCopies } from '#lib/desk/office/copy-office-files.ts';
import * as m from '#lib/paraglide/messages.js';

const MAX_NAMES_SHOWN = 5;

let { names, formulasLost, picturesLost }: Pick<OfficeCopies, 'names' | 'formulasLost' | 'picturesLost'> = $props();

const shown = $derived(names.slice(0, MAX_NAMES_SHOWN).join(', ') + (names.length > MAX_NAMES_SHOWN ? ' …' : ''));
</script>

<p>{m.workspace_local_copied({ names: shown })}</p>
{#if formulasLost > 0}<p>{m.workspace_local_copied_formulas({ count: formulasLost })}</p>{/if}
{#if picturesLost > 0}<p>{m.workspace_local_copied_pictures({ count: picturesLost })}</p>{/if}

<style>
	p {
		margin: 0;
	}
</style>
