<script lang="ts">
import { MarkdownProse } from '#lib/components/composites/markdown/index.ts';
import { renderDocument } from '#lib/utils/markdown.ts';
import type { DocumentId } from '#lib/workspace/identity.ts';
import type { DocumentEditorProps } from './document-editors.ts';
import { shownText } from './typed-text.ts';

const TYPING_PAUSE_MS = 250;

let { content, documentAt, onopen }: Pick<DocumentEditorProps, 'content' | 'documentAt' | 'onopen'> = $props();

// svelte-ignore state_referenced_locally
let settled = $state(content);
const html = $derived(renderDocument(shownText(settled), documentAt));

$effect(() => {
	const typed = content;
	const timer = setTimeout(() => {
		settled = typed;
	}, TYPING_PAUSE_MS);
	return () => clearTimeout(timer);
});

function openLinked(preview: HTMLElement) {
	const open = ({ target }: MouseEvent) => {
		const link = target instanceof Element ? target.closest<HTMLElement>('[data-document]') : null;
		if (link) onopen(link.dataset.document as DocumentId);
	};
	preview.addEventListener('click', open);
	return () => preview.removeEventListener('click', open);
}
</script>

<div {@attach openLinked}>
	<MarkdownProse {html} narrate={false} />
</div>

<style>
	div :global([data-document]) {
		color: var(--color-primary);
		text-decoration: underline;
		cursor: pointer;
	}

	div :global([data-picture]) {
		padding: 0 var(--spacing-2);
		color: var(--color-muted);
		border: 1px dashed var(--color-border);
	}
</style>
