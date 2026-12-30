<script lang="ts">
import { onDestroy, untrack } from 'svelte';
import { SvelteMap } from 'svelte/reactivity';
import { MarkdownProse } from '#lib/components/composites/markdown/index.ts';
import { renderDocument } from '#lib/utils/markdown.ts';
import type { AssetId, DocumentId } from '#lib/workspace/identity.ts';
import type { DocumentEditorProps } from './document-editors.ts';
import { shownText } from './typed-text.ts';

const TYPING_PAUSE_MS = 250;

let {
	content,
	documentAt,
	pictureAt,
	readPicture,
	onopen,
}: Pick<DocumentEditorProps, 'content' | 'documentAt' | 'pictureAt' | 'readPicture' | 'onopen'> = $props();

/** Null while a picture is read, and for good when it cannot be. */
const addresses = new SvelteMap<AssetId, string | null>();
let isGone = false;

// svelte-ignore state_referenced_locally
let settled = $state(content);
const html = $derived(renderDocument(shownText(settled), documentAt, pictureAt));

$effect(() => {
	const typed = content;
	const timer = setTimeout(() => {
		settled = typed;
	}, TYPING_PAUSE_MS);
	return () => clearTimeout(timer);
});

onDestroy(() => {
	isGone = true;
	for (const address of addresses.values()) if (address) URL.revokeObjectURL(address);
});

async function read(picture: AssetId) {
	addresses.set(picture, null);
	const found = await readPicture(picture);
	if (found && !isGone) addresses.set(picture, URL.createObjectURL(found));
}

function showPictures(preview: HTMLElement) {
	if (!html.includes('data-asset=')) return;
	for (const image of preview.querySelectorAll<HTMLImageElement>('img[data-asset]')) {
		const picture = image.dataset.asset as AssetId;
		const address = addresses.get(picture);
		if (address) image.src = address;
		else if (address === undefined) untrack(() => void read(picture));
	}
}

function openLinked(preview: HTMLElement) {
	const open = ({ target }: MouseEvent) => {
		const link = target instanceof Element ? target.closest<HTMLElement>('[data-document]') : null;
		if (link) onopen(link.dataset.document as DocumentId);
	};
	preview.addEventListener('click', open);
	return () => preview.removeEventListener('click', open);
}
</script>

<div {@attach openLinked} {@attach showPictures}>
	<MarkdownProse {html} narrate={false} />
</div>

<style>
	div :global([data-document]) {
		color: var(--color-primary);
		text-decoration: underline;
		cursor: pointer;
	}

	div :global(img) {
		max-width: 100%;
		height: auto;
	}

	div :global([data-picture]) {
		padding: 0 var(--spacing-2);
		color: var(--color-muted);
		border: 1px dashed var(--color-border);
	}
</style>
