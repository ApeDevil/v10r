<!--
@component
RadioGroup — one choice among a few visible options (bits-ui RadioGroup).

Arrow keys move and select, Tab enters and leaves the group once, `name` submits the value with
its `<form>` (a hidden input), `required` and `disabled` behave natively. Name the group with
`legend` (a visible `<fieldset>` legend) or `aria-label`.
-->
<script lang="ts">
import { RadioGroup as RadioGroupPrimitive } from 'bits-ui';
import { cn } from '#lib/utils/cn.ts';

interface Option {
	value: string;
	label: string;
	description?: string;
	icon?: string;
	disabled?: boolean;
}

type Name = { legend: string; 'aria-label'?: never } | { legend?: never; 'aria-label': string };

type Props = Name & {
	options: Option[];
	value?: string;
	name?: string;
	required?: boolean;
	disabled?: boolean;
	orientation?: 'vertical' | 'horizontal';
	onchange?: (value: string) => void;
	class?: string;
};

let {
	options,
	value = $bindable(''),
	name,
	required = false,
	disabled = false,
	orientation = 'vertical',
	legend,
	'aria-label': ariaLabel,
	onchange,
	class: className,
}: Props = $props();

const groupId = $props.id();
</script>

<fieldset class={cn('radio-group m-0 border-0 p-0', className)}>
	{#if legend}<legend id="{groupId}-legend" class="mb-2 text-fluid-sm font-medium text-fg">{legend}</legend>{/if}
	<RadioGroupPrimitive.Root
		bind:value
		{name}
		{required}
		{disabled}
		{orientation}
		aria-label={legend ? undefined : ariaLabel}
		aria-labelledby={legend ? `${groupId}-legend` : undefined}
		onValueChange={(v) => onchange?.(v)}
		class={cn('flex gap-3', orientation === 'vertical' ? 'flex-col' : 'flex-row flex-wrap')}
	>
		{#each options as option (option.value)}
			{@const itemId = `${groupId}-${option.value}`}
			<div class="flex items-start gap-2">
				<RadioGroupPrimitive.Item id={itemId} aria-labelledby="{itemId}-label" value={option.value} disabled={option.disabled} class="radio-item">
					{#snippet children({ checked })}
						<span class="radio-dot" class:checked aria-hidden="true"></span>
					{/snippet}
				</RadioGroupPrimitive.Item>
				<label id="{itemId}-label" for={itemId} class="flex cursor-pointer flex-col text-fluid-sm text-fg">
					<span class="inline-flex items-center gap-1">
						{#if option.icon}<span class={option.icon} aria-hidden="true"></span>{/if}
						{option.label}
					</span>
					{#if option.description}<span class="text-fluid-xs text-muted">{option.description}</span>{/if}
				</label>
			</div>
		{/each}
	</RadioGroupPrimitive.Root>
</fieldset>

<style>
	:global(.radio-item) {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 1.125rem;
		height: 1.125rem;
		margin-top: 0.125rem;
		border-radius: 9999px;
		border: 1.5px solid var(--color-input-border);
		background-color: var(--color-input);
		flex-shrink: 0;
	}

	:global(.radio-item:focus-visible) {
		outline: 2px solid var(--color-primary);
		outline-offset: 2px;
	}

	:global(.radio-item[data-state='checked']) {
		border-color: var(--color-primary);
	}

	:global(.radio-item[data-disabled]) {
		opacity: 0.5;
		cursor: not-allowed;
	}

	.radio-dot {
		width: 0.5rem;
		height: 0.5rem;
		border-radius: 9999px;
	}

	.radio-dot.checked {
		background-color: var(--color-primary);
	}
</style>
