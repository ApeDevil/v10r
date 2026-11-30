<script lang="ts">
import type { AttachmentPoint } from '#lib/3d/customization.ts';
import { Switch } from '#lib/components/primitives/switch/index.ts';

interface Props {
	points: AttachmentPoint[];
	enabled: Record<string, boolean>;
	disabledIds?: Set<string>;
	ontoggle: (accessoryId: string, active: boolean) => void;
}

let { points, enabled, disabledIds, ontoggle }: Props = $props();
</script>

{#each points as point (point.id)}
	<fieldset class="attachment-group">
		<legend class="group-label">{point.label}</legend>
		<div class="accessory-items">
			{#each point.accessories as acc (acc.id)}
				{@const isActive = enabled[acc.id] ?? false}
				{@const isDisabled = disabledIds?.has(acc.id) ?? false}
				<div class="accessory-toggle" class:disabled={isDisabled}>
					<Switch
						size="sm"
						label={acc.label}
						checked={isActive}
						disabled={isDisabled}
						onCheckedChange={(checked) => ontoggle(acc.id, checked)}
						class="flex-1"
					/>
					<span class="accessory-swatch" style:background-color={acc.color} aria-hidden="true"></span>
				</div>
			{/each}
		</div>
	</fieldset>
{/each}

<style>
	.attachment-group {
		border: none;
		padding: 0;
		margin: 0;
	}

	.group-label {
		font-size: var(--text-fluid-sm);
		font-weight: 500;
		color: var(--color-fg);
		margin-bottom: var(--spacing-2);
	}

	.accessory-items {
		display: flex;
		flex-direction: column;
		gap: var(--spacing-2);
	}

	.accessory-toggle {
		display: flex;
		align-items: center;
		gap: var(--spacing-2);
		padding: var(--spacing-1) 0;
	}

	/* The Switch dims itself when disabled; the swatch follows. */
	.accessory-toggle.disabled .accessory-swatch {
		opacity: 0.4;
	}

	.accessory-swatch {
		width: 16px;
		height: 16px;
		border-radius: var(--radius-full);
		border: 1px solid color-mix(in srgb, var(--color-fg) 15%, transparent);
		flex-shrink: 0;
	}
</style>
