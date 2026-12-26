<script lang="ts">
import { Switch as SwitchPrimitive } from 'bits-ui';
import { enclosingFormField } from '#lib/components/primitives/form-field-context.ts';
import { cn } from '#lib/utils/cn.ts';
import { type SwitchVariants, switchRootVariants, switchThumbVariants } from './switch';

type Name = { label: string; 'aria-label'?: never } | { label?: never; 'aria-label': string };

type Props = Name &
	SwitchVariants & {
		id?: string;
		checked?: boolean;
		disabled?: boolean;
		/** Names the switch where its visible label alone does not say what it switches. */
		'aria-labelledby'?: string;
		class?: string;
		/** Callback fired when checked state changes. Use instead of bind:checked in list contexts. */
		onCheckedChange?: (checked: boolean) => void;
	};

let {
	id: propId,
	checked = $bindable(false),
	disabled = false,
	size = 'md',
	label,
	'aria-label': ariaLabel,
	'aria-labelledby': ariaLabelledby,
	class: className,
	onCheckedChange,
}: Props = $props();

const field = enclosingFormField();
const uid = $props.id();
// svelte-ignore state_referenced_locally
const id = propId ?? field?.fieldId ?? uid;
</script>

{#if label}
	<div class={cn('switch-wrap flex items-center gap-2', className)}>
		<SwitchPrimitive.Root
			bind:checked
			{disabled}
			{id}
			aria-labelledby={ariaLabelledby ?? field?.labelId ?? `${id}-label`}
			aria-describedby={field?.describedBy}
			{onCheckedChange}
			class={cn(switchRootVariants({ size }))}
		>
			<SwitchPrimitive.Thumb class={cn(switchThumbVariants({ size }))} />
		</SwitchPrimitive.Root>
		<label
			id="{id}-label"
			for={id}
			class={cn('text-fluid-sm text-fg cursor-pointer select-none', {
				'opacity-50 cursor-not-allowed': disabled
			})}
		>
			{label}
		</label>
	</div>
{:else}
	<span class="switch-wrap">
		<SwitchPrimitive.Root
			bind:checked
			{disabled}
			{id}
			aria-label={ariaLabel}
			aria-describedby={field?.describedBy}
			{onCheckedChange}
			class={cn(switchRootVariants({ size }), className)}
		>
			<SwitchPrimitive.Thumb class={cn(switchThumbVariants({ size }))} />
		</SwitchPrimitive.Root>
	</span>
{/if}

<style>
	.switch-wrap :global([data-state="unchecked"]) {
		background: transparent;
		box-shadow: inset 0 0 0 1px var(--color-fg);
	}

	.switch-wrap :global([data-state="unchecked"] [data-state="unchecked"]) {
		background: transparent;
		box-shadow: inset 0 0 0 1px var(--color-fg);
	}
</style>
