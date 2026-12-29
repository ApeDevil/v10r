<script lang="ts">
import { Select as SelectPrimitive } from 'bits-ui';
import { enclosingFormField } from '#lib/components/primitives/form-field-context.ts';
import * as m from '#lib/paraglide/messages.js';
import { useSurface } from '#lib/styles/elevation.ts';
import { cn } from '#lib/utils/cn.ts';

interface Option {
	value: string;
	label: string;
	disabled?: boolean;
}

interface Props {
	options: Option[];
	value?: string;
	placeholder?: string;
	disabled?: boolean;
	error?: boolean;
	onchange?: (value: string) => void;
	class?: string;
	/** Id of the trigger, for a `<label for>`; a `FormField` around the select supplies it. */
	id?: string;
	/** Accessible name when no visible label names the select. */
	'aria-label'?: string;
	/**
	 * Form field name: the value is then submitted with its `<form>` like a native `<select>`
	 * (bits-ui renders a hidden input), including GET filter forms.
	 */
	name?: string;
	required?: boolean;
}

let {
	options,
	value = $bindable(''),
	placeholder = m.primitives_select_placeholder(),
	disabled = false,
	error = false,
	onchange,
	class: className,
	id,
	'aria-label': ariaLabel,
	name,
	required = false,
}: Props = $props();

const field = enclosingFormField();
const valueId = field && `${field.fieldId}-value`;

let selectedLabel = $derived(options.find((opt) => opt.value === value)?.label ?? '');

// Relative elevation — one rung above the surface that owns the trigger (a select inside a
// dialog resolves higher automatically).
const s = useSurface();
</script>

<SelectPrimitive.Root type="single" bind:value {disabled} {name} {required} onValueChange={(v) => onchange?.(v)}>
	<SelectPrimitive.Trigger
		class={cn(
			'select-trigger flex h-11 w-full items-center justify-between rounded-t-md px-4 py-2',
			'text-fluid-base text-fg',
			'focus-visible:outline-none',
			'disabled:cursor-not-allowed disabled:opacity-50',
			error && 'select-error',
			className
		)}
		aria-invalid={error ? 'true' : undefined}
		id={id ?? field?.fieldId}
		aria-label={ariaLabel}
		aria-labelledby={field && !ariaLabel ? `${field.labelId} ${valueId}` : undefined}
		aria-describedby={field?.describedBy}
	>
		<span id={valueId} class={cn('min-w-0 truncate', !value && 'text-muted')}>
			{selectedLabel || placeholder}
		</span>
		<span class="i-lucide-chevrons-up-down h-4 w-4 shrink-0 opacity-50" ></span>
	</SelectPrimitive.Trigger>

	<SelectPrimitive.Portal>
		<SelectPrimitive.Content
			{...s.attrs}
			class="z-dropdown max-h-[var(--bits-select-content-available-height,20rem)] w-[var(--bits-select-anchor-width)] overflow-y-auto rounded-md border"
			sideOffset={4}
			collisionPadding={8}
			side="bottom"
		>
			<SelectPrimitive.Viewport class="p-1">
				{#each options as option (option.value)}
					<SelectPrimitive.Item
						value={option.value}
						label={option.label}
						disabled={option.disabled}
						class={cn(
							'select-item relative flex w-full cursor-pointer select-none items-center rounded-sm px-2 py-1.5',
							'text-fluid-sm text-fg outline-none',
							'data-[disabled]:pointer-events-none data-[disabled]:opacity-50'
						)}
					>
						<span>{option.label}</span>
						{#if value === option.value}
							<span class="i-lucide-check ml-auto h-4 w-4" ></span>
						{/if}
					</SelectPrimitive.Item>
				{/each}
			</SelectPrimitive.Viewport>
		</SelectPrimitive.Content>
	</SelectPrimitive.Portal>
</SelectPrimitive.Root>

<style>
	:global(.select-trigger) {
		background-color: var(--color-input);
		border: none;
		border-bottom: 1px solid var(--color-input-border);
		transition: border-bottom-color 150ms ease, border-bottom-width 150ms ease;
	}

	:global(.select-trigger:focus-visible) {
		border-bottom: 2px solid var(--color-primary);
	}

	:global(.select-trigger.select-error) {
		border-bottom-color: var(--color-error);
	}

	/* UnoCSS can't apply opacity modifiers with CSS variable colors — use color-mix() */
	:global(.select-item[data-highlighted]) {
		background-color: color-mix(in srgb, var(--color-muted) 10%, transparent);
	}
</style>
