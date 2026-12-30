<script lang="ts">
import { tick } from 'svelte';
import { Textarea } from '#lib/components/primitives/index.ts';
import type { DocumentEditorProps } from './document-editors.ts';
import type { TextChange } from './markdown-tools.ts';
import { placeAfterChange, shownText, typedInto } from './typed-text.ts';

let {
	content,
	readonly,
	label,
	onedit,
	takeFiles,
	onkeydown,
}: Pick<DocumentEditorProps, 'content' | 'readonly' | 'label' | 'onedit'> &
	Partial<Pick<DocumentEditorProps, 'takeFiles'>> & { onkeydown?: (event: KeyboardEvent) => void } = $props();

let field = $state<HTMLTextAreaElement | null>(null);

/** A browser puts the cursor at the end of a text it is given. Another program's change must not move it. */
$effect.pre(() => {
	const next = shownText(content);
	if (!field || field.value === next) return;
	const { value, selectionStart, selectionEnd, selectionDirection, scrollTop } = field;
	void tick().then(() => {
		if (field?.value !== next) return;
		const [start, end] = [selectionStart, selectionEnd].map((place) => placeAfterChange(value, next, place));
		field.setSelectionRange(start, end, selectionDirection);
		field.scrollTop = scrollTop;
	});
});

const holdsFiles = (transfer: DataTransfer | null): transfer is DataTransfer =>
	transfer?.types.includes('Files') ?? false;

/** As typed, so that it can be undone. */
function insert(text: string) {
	if (!field || !text) return;
	field.focus();
	if (document.execCommand('insertText', false, text)) return;
	field.setRangeText(text, field.selectionStart, field.selectionEnd, 'end');
	onedit(typedInto(content, field.value));
}

export const selection = () => field && { text: field.value, start: field.selectionStart, end: field.selectionEnd };

/** Browsers bring the cursor of a field into view only when the field gets the focus. */
export function selectText(start: number, end: number) {
	if (!field) return;
	field.setSelectionRange(start, start);
	field.blur();
	field.focus();
	field.setSelectionRange(start, end);
}

export function change({ from, to, text, selected }: TextChange) {
	if (!field || readonly) return;
	field.focus();
	field.setSelectionRange(from, to);
	if (text) insert(text);
	else if (!document.execCommand('delete')) {
		field.setRangeText('', from, to, 'end');
		onedit(typedInto(content, field.value));
	}
	field.setSelectionRange(...selected);
}

function dragOver(event: DragEvent) {
	if (!takeFiles || readonly || !holdsFiles(event.dataTransfer)) return;
	event.preventDefault();
	event.dataTransfer.dropEffect = 'copy';
}

async function dropFiles(event: DragEvent) {
	if (!takeFiles || readonly || !holdsFiles(event.dataTransfer)) return;
	event.preventDefault();
	const taken = takeFiles(event.dataTransfer);
	const under = document.caretPositionFromPoint?.(event.clientX, event.clientY);
	if (under?.offsetNode === field) field?.setSelectionRange(under.offset, under.offset);
	insert(await taken);
}

/** Programs put a picture of copied text beside the text. Then the text is what was meant. */
async function pasteFiles(event: ClipboardEvent) {
	const { clipboardData } = event;
	if (!takeFiles || readonly || !holdsFiles(clipboardData) || clipboardData.types.includes('text/plain')) return;
	event.preventDefault();
	insert(await takeFiles(clipboardData));
}
</script>

<Textarea
	class="h-full resize-none font-mono text-sm"
	aria-label={label}
	autocomplete="off"
	{readonly}
	ondragover={dragOver}
	ondrop={dropFiles}
	onpaste={pasteFiles}
	{onkeydown}
	bind:ref={field}
	bind:value={() => shownText(content), (typed) => onedit(typedInto(content, typed))}
/>
