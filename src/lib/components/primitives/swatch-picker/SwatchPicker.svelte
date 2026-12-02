<!--
@component
SwatchPicker — one choice among colour swatches (bits-ui RadioGroup, so arrow keys, roving focus
and native form participation through `name`).

A swatch's colour is the option's own value to show (a chart token such as `var(--chart-3)`, or a
material's colour from its data): this component draws it, it never defines one. Each swatch is
named by its `label`; the colour alone never carries the meaning. `none` adds a first "no colour"
choice whose value is the empty string.
-->
<script lang="ts">
import { RadioGroup as RadioGroupPrimitive } from 'bits-ui';
import { cn } from '#lib/utils/cn.ts';

interface Swatch {
	value: string;
	label: string;
	/** The CSS colour to draw (a token reference or a data colour). */
	color: string;
	disabled?: boolean;
}

interface Props {
	swatches: Swatch[];
	value?: string;
	name?: string;
	disabled?: boolean;
	/** Label of an extra "no colour" choice (value `''`), when the field is optional. */
	none?: string;
	size?: 'sm' | 'md';
	'aria-label': string;
	onchange?: (value: string) => void;
	class?: string;
}

let {
	swatches,
	value = $bindable(''),
	name,
	disabled = false,
	none,
	size = 'md',
	'aria-label': ariaLabel,
	onchange,
	class: className,
}: Props = $props();
</script>

<RadioGroupPrimitive.Root
	bind:value
	{name}
	{disabled}
	orientation="horizontal"
	aria-label={ariaLabel}
	onValueChange={(v) => onchange?.(v)}
	class={cn('swatch-picker flex flex-wrap gap-2', className)}
>
	{#if none}
		<RadioGroupPrimitive.Item value="" aria-label={none} title={none} class={cn('swatch swatch-none', size)}>
			<span class="i-lucide-x" aria-hidden="true"></span>
		</RadioGroupPrimitive.Item>
	{/if}
	{#each swatches as swatch (swatch.value)}
		<RadioGroupPrimitive.Item
			value={swatch.value}
			disabled={swatch.disabled}
			aria-label={swatch.label}
			title={swatch.label}
			class={cn('swatch', size)}
			style="--swatch-color: {swatch.color}"
		>
			{#snippet children({ checked })}
				{#if checked}<span class="swatch-check i-lucide-check" aria-hidden="true"></span>{/if}
			{/snippet}
		</RadioGroupPrimitive.Item>
	{/each}
</RadioGroupPrimitive.Root>

<style>
	:global(.swatch-picker .swatch) {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		border-radius: 9999px;
		border: 2px solid var(--color-border);
		background-color: var(--swatch-color, transparent);
		cursor: pointer;
		transition: transform var(--duration-fast) var(--ease-default), border-color var(--duration-fast) var(--ease-default);
	}

	:global(.swatch-picker .swatch.md) {
		width: 1.75rem;
		height: 1.75rem;
	}

	:global(.swatch-picker .swatch.sm) {
		width: 1.25rem;
		height: 1.25rem;
	}

	:global(.swatch-picker .swatch:hover:not([data-disabled])) {
		transform: scale(1.1);
	}

	:global(.swatch-picker .swatch[data-state='checked']) {
		border-color: var(--color-fg);
		box-shadow: 0 0 0 2px var(--color-bg), 0 0 0 4px var(--color-fg);
	}

	:global(.swatch-picker .swatch:focus-visible) {
		outline: 2px solid var(--color-primary);
		outline-offset: 3px;
	}

	:global(.swatch-picker .swatch[data-disabled]) {
		opacity: 0.4;
		cursor: not-allowed;
	}

	:global(.swatch-picker .swatch-none) {
		color: var(--color-muted);
		background-color: var(--color-bg);
	}

	/* The check sits on an arbitrary colour: a contrasting ring keeps it legible on any swatch. */
	.swatch-check {
		color: var(--color-bg);
		filter: drop-shadow(0 0 1px var(--color-fg));
	}
</style>
