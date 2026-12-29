<!--
@component
What was deleted from the open project lately, with a way back.
-->
<script lang="ts">
import { Button, Dialog } from '#lib/components/primitives/index.ts';
import { formatDate, getLocale } from '#lib/i18n/index.ts';
import * as m from '#lib/paraglide/messages.js';
import { DELETED_DOCUMENTS_DAYS } from '#lib/workspace/file-storage.ts';
import type { DeletedDocument } from '#lib/workspace/storage.ts';
import { problemText } from './local-messages.ts';
import { localWorkspaceSession } from './local-workspace-session.svelte.ts';

let { onclose }: { onclose: () => void } = $props();

const session = localWorkspaceSession();
let deleted = $state.raw<DeletedDocument[] | null>(null);

async function read() {
	deleted = await session.deletedDocuments();
}
void read();

async function restore(document: DeletedDocument) {
	await session.restoreDeleted([document]);
	if (!session.problem) await read();
}
</script>

<Dialog
	bind:open={() => true, (open) => { if (!open) onclose(); }}
	title={m.workspace_local_recently_deleted()}
	description={m.workspace_local_recently_deleted_text({ days: DELETED_DOCUMENTS_DAYS })}
	class="sm:max-w-xl"
>
	{#if session.problem}<p role="alert">{problemText(session.problem)}</p>{/if}
	{#if deleted?.length === 0}
		<p>{m.workspace_local_recently_deleted_none()}</p>
	{:else if deleted}
		<ul>
			{#each deleted as document (document.id)}
				<li>
					<span class="what">
						<strong>{document.path}</strong>
						<span class="when">{formatDate(new Date(document.deletedAt), getLocale(), { dateStyle: 'medium', timeStyle: 'short' })}</span>
					</span>
					<Button size="sm" variant="outline" disabled={session.busy} aria-label={`${m.workspace_local_restore()} ${document.path}`} onclick={() => restore(document)}>
						{m.workspace_local_restore()}
					</Button>
				</li>
			{/each}
		</ul>
	{/if}
</Dialog>

<style>
	ul {
		max-height: min(60dvh, 28rem);
		margin: 0;
		padding: 0;
		overflow: auto;
	}

	li {
		display: flex;
		align-items: center;
		gap: var(--spacing-3);
		padding: var(--spacing-2) 0;
		font-size: var(--text-fluid-sm);
	}

	.what {
		display: grid;
		flex: 1;
		min-width: 0;
		overflow-wrap: anywhere;
	}

	.when {
		font-size: var(--text-fluid-xs);
		color: var(--color-muted);
	}

	p {
		margin: 0;
		font-size: var(--text-fluid-sm);
	}
</style>
