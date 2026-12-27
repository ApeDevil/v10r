<script lang="ts">
import type { WorkspacePlace } from '#lib/workspace/tab-workspace.ts';
import WorkspaceBackupDialog from './WorkspaceBackupDialog.svelte';
import WorkspaceTabNotice from './WorkspaceTabNotice.svelte';

let { initialPlace, locale }: { initialPlace: WorkspacePlace | null; locale: string } = $props();

let open = $state(true);
// svelte-ignore state_referenced_locally
let place = $state.raw(initialPlace);

export const currentPlace = () => place;
</script>

{#if place?.kind === 'tab'}<WorkspaceTabNotice tab={place.tab} onsave={() => (open = true)} />{/if}
<WorkspaceBackupDialog bind:open {locale} {place} onopenedintab={(tab) => (place = { kind: 'tab', tab })} />
