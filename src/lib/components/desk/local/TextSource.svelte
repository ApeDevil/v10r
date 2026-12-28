<script lang="ts">
import { Textarea } from '#lib/components/primitives/index.ts';
import type { DocumentEditorProps } from './document-editors.ts';
import { shownText, typedInto } from './typed-text.ts';

let { content, readonly, label, onedit }: Pick<DocumentEditorProps, 'content' | 'readonly' | 'label' | 'onedit'> =
	$props();
</script>

<Textarea
	class="h-full resize-none font-mono text-sm"
	aria-label={label}
	autocomplete="off"
	{readonly}
	bind:value={() => shownText(content), (typed) => onedit(typedInto(content, typed))}
/>
