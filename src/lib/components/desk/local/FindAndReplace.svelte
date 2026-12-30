<script lang="ts">
import { onMount } from 'svelte';
import { Button, IconButton, Input } from '#lib/components/primitives/index.ts';
import * as m from '#lib/paraglide/messages.js';
import { type EditedField, placesOf, replacedAll } from './markdown-tools.ts';

interface Props {
	text: string;
	field: EditedField;
	readonly: boolean;
	onclose: () => void;
}

let { text, field, readonly, onclose }: Props = $props();

const SHOWN_AROUND = 40;

let row = $state<HTMLElement>();
let sought = $state('');
let replacement = $state('');
/** The match that was shown last. */
let shownAt = $state<number | null>(null);

const places = $derived(placesOf(text, sought));
const current = $derived(places.findIndex(([start]) => start === shownAt));

/** A field shows its selection only while it is typed in, so the line of the match stands here. */
const line = $derived.by(() => {
	if (current < 0) return null;
	const [start, end] = places[current];
	const before = text.slice(text.lastIndexOf('\n', start - 1) + 1, start).slice(-SHOWN_AROUND);
	const [after] = text.slice(end, end + SHOWN_AROUND).split('\n', 1);
	return { before, word: text.slice(start, end), after };
});

onMount(() => {
	const selected = field.read();
	const words = selected?.text.slice(selected.start, selected.end) ?? '';
	if (words && !words.includes('\n')) sought = words;
	row?.querySelector('input')?.focus();
});

function show([start, end]: readonly [number, number]) {
	const typing = document.activeElement;
	shownAt = start;
	field.selectText(start, end);
	if (typing instanceof HTMLElement && row?.contains(typing)) typing.focus();
}

function step(by: 1 | -1) {
	if (places.length === 0) return;
	const from = shownAt ?? field.read()?.start ?? 0;
	const next =
		by === 1
			? (places.find(([start]) => (shownAt === null ? start >= from : start > from)) ?? places[0])
			: (places.findLast(([start]) => start < from) ?? places[places.length - 1]);
	show(next);
}

function replace() {
	if (current < 0) return step(1);
	const [from, to] = places[current];
	field.change({ from, to, text: replacement, selected: [from, from + replacement.length] });
	const after = placesOf(field.read()?.text ?? '', sought);
	const next = after.find(([start]) => start >= from + replacement.length) ?? after[0];
	if (next) show(next);
	else shownAt = null;
	row?.querySelector('input')?.focus();
}

function replaceEvery() {
	const change = replacedAll(text, sought, replacement);
	if (change) field.change(change);
	shownAt = null;
}

/** The match stays selected in the text, where a person goes on. */
function close() {
	onclose();
	if (current >= 0) field.selectText(...places[current]);
}

function onkeydown(event: KeyboardEvent) {
	if (event.key !== 'Escape') return;
	event.stopPropagation();
	close();
}
</script>

<div class="find" role="search" aria-label={m.workspace_text_find()} bind:this={row}>
	<form autocomplete="off" onsubmit={(event) => { event.preventDefault(); step(1); }}>
		<Input class="h-8" type="search" aria-label={m.workspace_text_find_words()} placeholder={m.workspace_text_find_words()} autocomplete="off" maxlength={200} {onkeydown} oninput={() => (shownAt = null)} bind:value={sought} />
		<IconButton size="sm" type="button" icon="i-lucide-chevron-up" label={m.workspace_text_find_previous()} title={m.workspace_text_find_previous()} disabled={places.length === 0} onclick={() => step(-1)} />
		<IconButton size="sm" type="submit" icon="i-lucide-chevron-down" label={m.workspace_text_find_next()} title={m.workspace_text_find_next()} disabled={places.length === 0} />
		<span role="status">
			{#if sought}{places.length === 0 ? m.workspace_text_find_none() : m.workspace_text_find_place({ at: current + 1, count: places.length })}{/if}
		</span>
	</form>
	<form autocomplete="off" onsubmit={(event) => { event.preventDefault(); replace(); }}>
		<Input class="h-8" aria-label={m.workspace_text_replacement()} placeholder={m.workspace_text_replacement()} autocomplete="off" maxlength={2000} {onkeydown} bind:value={replacement} />
		<Button size="sm" type="submit" variant="outline" disabled={readonly || places.length === 0}>{m.workspace_text_replace()}</Button>
		<Button size="sm" type="button" variant="ghost" disabled={readonly || places.length === 0} onclick={replaceEvery}>{m.workspace_text_replace_all()}</Button>
	</form>
	<IconButton size="sm" icon="i-lucide-x" label={m.workspace_text_find_close()} title={m.workspace_text_find_close()} onclick={close} />
	{#if line}<p>{line.before}<mark>{line.word}</mark>{line.after}</p>{/if}
</div>

<style>
	.find,
	form {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--spacing-1);
	}

	.find {
		flex: none;
		gap: var(--spacing-2);
		padding: var(--spacing-1) var(--spacing-2);
		border-bottom: 1px solid var(--color-border);
	}

	form :global(input) {
		width: 11rem;
	}

	p {
		flex-basis: 100%;
		margin: 0;
		overflow: hidden;
		font-size: var(--text-fluid-xs);
		text-overflow: ellipsis;
		white-space: pre;
	}

	span {
		min-width: 4.5rem;
		font-size: var(--text-fluid-xs);
		color: var(--color-muted);
	}
</style>
