<!--
@component
The documents that hold the typed words. File names match at once; the texts follow, and a result never outlives its words.
-->
<script lang="ts">
import { SvelteMap } from 'svelte/reactivity';
import { Button } from '#lib/components/primitives/index.ts';
import * as m from '#lib/paraglide/messages.js';
import type { DocumentId } from '#lib/workspace/identity.ts';
import type { FoundLine } from './found-line.ts';
import { documentIcon } from './local-nodes.ts';
import { localWorkspaceSession } from './local-workspace-session.svelte.ts';

interface Props {
	words: string;
	onopen: (document: DocumentId) => void;
}

let { words, onopen }: Props = $props();

const TYPING_PAUSE_MS = 200;
const LINES_SHOWN = 50;

const session = localWorkspaceSession();

let answered = $state.raw<{ words: string; found: ReadonlySet<DocumentId> | null } | null>(null);
const lines = new SvelteMap<DocumentId, FoundLine>();

const typed = $derived(words.normalize('NFC').toLowerCase());
const answer = $derived(answered?.words === words ? answered : null);
const shown = $derived(
	session.contents?.documents.filter(
		({ id, path }) => path.normalize('NFC').toLowerCase().includes(typed) || answer?.found?.has(id),
	) ?? [],
);

async function look(asked: string, isAsked: () => boolean) {
	const found = await session.findDocuments(asked);
	if (!isAsked()) return;
	answered = { words: asked, found: found && new Set(found) };
	for (const id of found?.slice(0, LINES_SHOWN) ?? []) {
		const line = await session.lineWith(id, asked);
		if (!isAsked()) return;
		if (line) lines.set(id, line);
	}
}

$effect(() => {
	const asked = words;
	if (!session.contents) return;
	let isAsked = true;
	lines.clear();
	const timer = setTimeout(() => void look(asked, () => isAsked), TYPING_PAUSE_MS);
	return () => {
		clearTimeout(timer);
		isAsked = false;
	};
});
</script>

<div class="found" aria-busy={!answer}>
	<p role="status">
		{#if !answer}
			{m.workspace_local_find_searching()}
		{:else if !answer.found}
			{m.workspace_local_find_failed()}
		{:else if shown.length === 0}
			{m.workspace_local_find_none()}
		{/if}
	</p>
	<ul>
		{#each shown as { id, path } (id)}
			{@const line = lines.get(id)}
			<li>
				<Button size="sm" variant="ghost" class="h-auto w-full justify-start py-1" icon={documentIcon(path, session.kinds.get(id))} onclick={() => onopen(id)}>
					<span class="result">
						<span class="path">{path}</span>
						{#if line}<span class="line">{line.before}<mark>{line.word}</mark>{line.after}</span>{/if}
					</span>
				</Button>
			</li>
		{/each}
	</ul>
</div>

<style>
	.found {
		flex: 1;
		min-height: 0;
		padding: var(--spacing-1) var(--spacing-3);
		overflow: auto;
	}

	p,
	ul {
		margin: 0;
		padding: 0;
		list-style: none;
	}

	.result {
		display: grid;
		flex: 1;
		min-width: 0;
		text-align: start;
	}

	.path,
	.line {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.line {
		font-size: var(--text-fluid-xs);
		font-weight: normal;
		color: var(--color-muted);
	}

	mark {
		color: var(--color-fg);
		background: color-mix(in srgb, var(--color-warning) 35%, transparent);
	}
</style>
