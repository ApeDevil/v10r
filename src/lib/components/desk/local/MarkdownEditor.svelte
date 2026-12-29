<script lang="ts">
import * as m from '#lib/paraglide/messages.js';
import type { DocumentEditorProps } from './document-editors.ts';
import TextSource from './TextSource.svelte';

let { content, readonly, label, onedit, documentAt, onopen, previewing }: DocumentEditorProps = $props();

let DocumentPreview = $state.raw<typeof import('./DocumentPreview.svelte').default | null>(null);
let unloadable = $state(false);

$effect(() => {
	if (!previewing || DocumentPreview) return;
	unloadable = false;
	import('./DocumentPreview.svelte').then(
		(loaded) => {
			DocumentPreview = loaded.default;
		},
		() => {
			unloadable = true;
		},
	);
});
</script>

{#snippet unavailable()}
	<p role="alert">{m.workspace_local_no_preview()}</p>
{/snippet}

<div class="markdown-editor">
	<div class="views" class:previewing>
		<TextSource {content} {readonly} {label} {onedit} />
		{#if previewing}
			<section aria-label={m.showcase_desk_guest_notes_preview()}>
				{#if unloadable}
					{@render unavailable()}
				{:else if DocumentPreview}
					<svelte:boundary failed={unavailable}>
						<DocumentPreview {content} {documentAt} {onopen} />
					</svelte:boundary>
				{/if}
			</section>
		{/if}
	</div>
</div>

<style>
	.markdown-editor {
		container-type: inline-size;
		display: flex;
		flex-direction: column;
		height: 100%;
		min-height: 0;
	}

	.views {
		display: grid;
		flex: 1;
		min-height: 0;
	}

	.previewing {
		grid-template-rows: repeat(2, minmax(0, 1fr));
	}

	@container (min-width: 40rem) {
		.previewing {
			grid-template-rows: minmax(0, 1fr);
			grid-template-columns: repeat(2, minmax(0, 1fr));
		}
	}

	section {
		min-width: 0;
		padding: var(--spacing-3);
		overflow: auto;
		overflow-wrap: anywhere;
	}
</style>
