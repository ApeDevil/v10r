<script lang="ts">
import { MarkdownProse } from '#lib/components/composites/markdown/index.ts';
import { Button, Textarea } from '#lib/components/primitives/index.ts';
import * as m from '#lib/paraglide/messages.js';
import { renderMarkdown } from '#lib/utils/markdown.ts';
import { GUEST_NOTES_KEY } from './guest-desk-catalog.ts';

let text = $state(localStorage.getItem(GUEST_NOTES_KEY) ?? m.showcase_desk_guest_notes_sample());
let preview = $state(true);
const html = $derived(renderMarkdown(text));

let timer: ReturnType<typeof setTimeout> | undefined;

function scheduleSave() {
	clearTimeout(timer);
	timer = setTimeout(() => localStorage.setItem(GUEST_NOTES_KEY, text), 400);
}

$effect(() => () => {
	clearTimeout(timer);
	localStorage.setItem(GUEST_NOTES_KEY, text);
});
</script>

<div class="flex flex-col gap-3 h-full min-h-0 p-3 overflow-auto" data-testid="guest-notes">
	<div>
		<Button size="sm" variant="outline" aria-pressed={preview} onclick={() => (preview = !preview)}>
			<span class="i-lucide-eye" aria-hidden="true"></span>
			{preview ? m.showcase_desk_guest_notes_hide_preview() : m.showcase_desk_guest_notes_show_preview()}
		</Button>
	</div>
	<Textarea bind:value={text} oninput={scheduleSave} aria-label={m.showcase_desk_guest_notes_source()} rows={8} class="font-mono" />
	{#if preview}
		<section aria-label={m.showcase_desk_guest_notes_preview()}>
			<MarkdownProse {html} />
		</section>
	{/if}
</div>
