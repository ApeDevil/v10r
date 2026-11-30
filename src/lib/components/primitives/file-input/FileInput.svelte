<!--
@component
FileInput — choose files with a button-styled control.

The native `<input type="file">` stays in the document (visually hidden, never `display:none`),
so the browser's picker, drag-free keyboard access, `required`, `accept`, `multiple`, `name` and
native form submission all keep working. The visible part is a `<label>` for it, styled as a
`Button`, so a click or Enter/Space on the focused input opens the picker. The chosen file names
are announced politely.
-->
<script lang="ts">
import type { HTMLInputAttributes } from 'svelte/elements';
import * as m from '#lib/paraglide/messages.js';
import { cn } from '#lib/utils/cn.ts';
import { type ButtonVariants, buttonVariants } from '../button';
import { Spinner } from '../spinner';

type Props = Omit<HTMLInputAttributes, 'type' | 'class' | 'value' | 'files' | 'size'> & {
	/** The button text. */
	label: string;
	/** UnoCSS icon class shown before the label. */
	icon?: string;
	variant?: ButtonVariants['variant'];
	size?: ButtonVariants['size'];
	/** The selected files (bindable). */
	files?: FileList | null;
	/** Busy with the chosen file: shows a spinner and blocks another choice. */
	loading?: boolean;
	/** Show the chosen file names after the button. */
	showSelection?: boolean;
	class?: string;
	/** The native input, for resetting it from the owner (`ref.value = ''`). */
	ref?: HTMLInputElement | null;
};

let {
	label,
	icon = 'i-lucide-upload',
	variant = 'outline',
	size = 'md',
	files = $bindable(null),
	showSelection = false,
	loading = false,
	class: className,
	ref = $bindable(null),
	id,
	disabled,
	...rest
}: Props = $props();

const fallbackId = $props.id();
const inputId = $derived(id ?? `file-${fallbackId}`);
const chosen = $derived(files ? Array.from(files, (f) => f.name).join(', ') : '');
</script>

<span class={cn('file-input inline-flex items-center gap-3', className)}>
	<input bind:this={ref} bind:files id={inputId} type="file" class="file-input-native sr-only" disabled={disabled || loading} aria-busy={loading || undefined} {...rest} />
	<label
		for={inputId}
		class={cn(buttonVariants({ variant, size }), 'file-input-label cursor-pointer gap-2', (disabled || loading) && 'pointer-events-none opacity-50')}
	>
		{#if loading}<Spinner size="sm" />{:else if icon}<span class={icon} aria-hidden="true"></span>{/if}
		{label}
	</label>
	{#if showSelection}
		<span class="text-fluid-sm text-muted" aria-live="polite">
			{chosen || m.primitives_file_input_none()}
		</span>
	{/if}
</span>

<style>
	/* The label is the visible control; focus on the hidden input shows on it. */
	.file-input-native:focus-visible + :global(.file-input-label) {
		outline: 2px solid var(--color-primary);
		outline-offset: 2px;
	}
</style>
