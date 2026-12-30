<script lang="ts">
import { onDestroy, untrack } from 'svelte';
import { SvelteMap } from 'svelte/reactivity';
import { MarkdownProse } from '#lib/components/composites/markdown/index.ts';
import { renderDocument, taskSign } from '#lib/utils/markdown.ts';
import type { AssetId, DocumentId } from '#lib/workspace/identity.ts';
import type { DocumentEditorProps } from './document-editors.ts';
import { taskPlaces } from './markdown-tools.ts';
import { shownText, typedInto } from './typed-text.ts';

const TYPING_PAUSE_MS = 250;

let {
	content,
	documentAt,
	pictureAt,
	readPicture,
	onopen,
	readonly,
	onedit,
}: Omit<DocumentEditorProps, 'label' | 'takeFiles' | 'previewing'> = $props();

/** Null while a picture is read, and for good when it cannot be. */
const addresses = new SvelteMap<AssetId, string | null>();
let isGone = false;

// svelte-ignore state_referenced_locally
let settled = $state(content);
const tasks = $derived(taskPlaces(shownText(settled)));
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

/** Drawing the text anew replaces its boxes, so the one just used gets the focus back. */
let usedTask: number | null = null;

function showTasks(preview: HTMLElement) {
	const boxes = html.includes('data-task') ? preview.querySelectorAll<HTMLButtonElement>('button[data-task]') : [];
	const isTickable = boxes.length === tasks.length && !readonly;
	boxes.forEach((box, at) => {
		box.disabled = !isTickable;
		box.dataset.task = String(at);
		box.ariaLabel = box.parentElement?.innerText.replace(/^[☐☑\s]+/, '').split('\n')[0] ?? '';
	});
	if (usedTask !== null) boxes[usedTask]?.focus();
	usedTask = null;
}

function tick(box: HTMLButtonElement) {
	const at = Number(box.dataset.task);
	const text = shownText(content);
	const place = taskPlaces(text)[at];
	if (place === undefined || text !== shownText(settled)) return;
	const isDone = text[place] !== ' ';
	usedTask = at;
	onedit(typedInto(content, `${text.slice(0, place)}${isDone ? ' ' : 'x'}${text.slice(place + 1)}`));
	box.ariaChecked = String(!isDone);
	box.textContent = taskSign(!isDone);
}

function openLinked(preview: HTMLElement) {
	const open = ({ target }: MouseEvent) => {
		const link = target instanceof Element ? target.closest<HTMLElement>('[data-document]') : null;
		if (link) onopen(link.dataset.document as DocumentId);
		const box = target instanceof Element ? target.closest<HTMLButtonElement>('button[data-task]') : null;
		if (box) tick(box);
	};
	preview.addEventListener('click', open);
	return () => preview.removeEventListener('click', open);
}
</script>

<div {@attach openLinked} {@attach showPictures} {@attach showTasks}>
	<MarkdownProse {html} narrate={false} />
</div>

<style>
	div :global([data-document]) {
		color: var(--color-primary);
		text-decoration: underline;
		cursor: pointer;
	}

	div :global([data-task]) {
		padding: 0;
		font: inherit;
		cursor: pointer;
	}

	div :global([data-task]:disabled) {
		cursor: default;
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
