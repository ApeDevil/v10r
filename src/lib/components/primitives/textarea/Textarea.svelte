<!--
@component
Textarea — multi-line text entry.

- `look="field"` (default): the form field (filled, bottom border, resizable).
- `look="composer"`: the one-row message composer (bordered, rounded, no resize handle).
- `autosize` (px): grows with its content up to that height, and shrinks back when cleared.
-->
<script lang="ts">
import type { HTMLTextareaAttributes } from 'svelte/elements';
import { cn } from '#lib/utils/cn.ts';

interface Props extends Omit<HTMLTextareaAttributes, 'value'> {
	value?: string;
	error?: boolean;
	class?: string;
	look?: 'field' | 'composer';
	/** Grow with the content up to this many pixels. */
	autosize?: number;
	/** The element, for focus and measurement by the owner. */
	ref?: HTMLTextAreaElement | null;
}

let {
	value = $bindable(''),
	ref = $bindable(null),
	error = false,
	look = 'field',
	autosize,
	class: className,
	oninput,
	...restProps
}: Props = $props();

function fit() {
	if (!ref || autosize === undefined) return;
	ref.style.height = 'auto';
	ref.style.height = `${Math.min(ref.scrollHeight, autosize)}px`;
}

$effect(() => {
	// Shrink back when the owner clears the value (after a send).
	if (autosize !== undefined && !value && ref) ref.style.height = 'auto';
});
</script>

<textarea
	bind:this={ref}
	bind:value
	class={cn(
		'flex w-full',
		look === 'field' ? 'min-h-[5.5rem] rounded-t-md px-4 py-2' : 'textarea-composer rounded-control px-3 py-2',
		'text-fluid-base text-fg placeholder:text-muted',
		'focus-visible:outline-none',
		'disabled:cursor-not-allowed disabled:opacity-50',
		error && 'textarea-error',
		className
	)}
	oninput={(e) => {
		fit();
		oninput?.(e);
	}}
	{...restProps}
	aria-invalid={error ? 'true' : undefined}
></textarea>

<style>
	textarea {
		background-color: var(--color-input);
		border: none;
		border-bottom: 1px solid var(--color-input-border);
		transition: border-bottom-color 150ms ease, border-bottom-width 150ms ease;
		resize: vertical;
		font-family: inherit;
	}

	textarea:focus-visible {
		border-bottom: 2px solid var(--color-primary);
	}

	textarea.textarea-error {
		border-bottom-color: var(--color-error);
	}

	textarea.textarea-composer {
		resize: none;
		border: 1px solid var(--color-border);
		background-color: color-mix(in srgb, var(--color-muted) 8%, transparent);
	}

	textarea.textarea-composer:focus-visible {
		border: 1px solid var(--color-border);
		background-color: transparent;
		box-shadow: 0 0 0 2px var(--color-primary);
	}
</style>
