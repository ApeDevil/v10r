<script lang="ts">
/**
 * Public style picker — choose palette, typography and shape one at a time.
 *
 * The sidebar dice rolls all three at once; this picks them individually. Both
 * write the visitor's own `v10r_style` cookie, so this works signed out.
 *
 * Each choice is a `SelectableCard`; the palette card adds its swatch row as content.
 */

import { Button, SelectableCard } from '#lib/components/primitives/index.ts';
import * as m from '#lib/paraglide/messages.js';
import { getStyle } from '#lib/state/style.svelte.ts';
import { getToast } from '#lib/state/toast.svelte.ts';
import type { Palette } from '#lib/styles/random/index.ts';
import { PALETTE_REGISTRY, RADIUS_REGISTRY, TYPOGRAPHY_REGISTRY } from '#lib/styles/random/index.ts';
import type { OwnedPalette } from './types';

interface Props {
	/** The signed-in visitor's saved palettes. Empty for guests. */
	customPalettes?: OwnedPalette[];
	oncustomize?: () => void;
	onedit?: (palette: OwnedPalette) => void;
	ondelete?: (palette: OwnedPalette) => void;
}

let { customPalettes = [], oncustomize, onedit, ondelete }: Props = $props();

const style = getStyle();
const toast = getToast();

/**
 * Shape labels come from messages, not RADIUS_REGISTRY[].name — the registry
 * names are English-only, and DE/RU translations for these three already ship.
 * The registry name is still what gets stored, so it matches the server echo.
 */
const shapeLabels: Record<string, () => string> = {
	R1: m.showcase_shell_style_shape_sharp,
	R2: m.showcase_shell_style_shape_smooth,
	R3: m.showcase_shell_style_shape_round,
};

/** Five representative tokens per palette — enough to read it at a glance. */
function swatches(p: Palette): string[] {
	return [p.light.primary, p.light.bg, p.light.fg, p.light.muted, p.light.accent ?? p.light['primary-dim']];
}

async function pickPalette(id: string, name: string) {
	await style.pick({ paletteId: id, paletteName: name }, toast);

	// A custom palette's CSS lives in a style element that only a full document
	// render injects (see the i18n hook) — client-side there is no rule for
	// [data-palette="CP_…"] and the page would fall back to the :root defaults.
	// The endpoint already wrote the cookie, so a reload renders it properly,
	// in both light and dark, with no second implementation of the block.
	if (id.startsWith('CP_')) location.reload();
}
</script>

<div class="picker">
	<section class="group">
		<h3 class="group-title">{m.showcase_shell_style_registry_palettes()}</h3>
		<div class="card-grid">
			{#each PALETTE_REGISTRY as p (p.id)}
				<SelectableCard
					selected={style.paletteId === p.id}
					disabled={style.picking}
					onclick={() => pickPalette(p.id, p.name)}
				>
					<span class="swatches" aria-hidden="true">
						{#each swatches(p) as color}
							<span class="swatch" style:background={color}></span>
						{/each}
					</span>
					<span class="card-name">{p.name}</span>
					<span class="card-desc">{p.description}</span>
				</SelectableCard>
			{/each}
		</div>

		<div class="group-actions">
			<Button type="button" variant="outline" onclick={() => oncustomize?.()}>
				<span class="i-lucide-wand-2 text-icon-sm mr-2" aria-hidden="true"></span>
				{m.showcase_shell_style_action_customize()}
			</Button>
		</div>

		{#if customPalettes.length > 0}
			<div class="owned">
				<h4 class="owned-title">{m.showcase_shell_style_my_palettes()}</h4>
				<div class="owned-list">
					{#each customPalettes as cp (cp.id)}
						<div class="owned-row" class:selected={style.paletteId === cp.id}>
							<SelectableCard
								look="plain"
								selected={style.paletteId === cp.id}
								disabled={style.picking}
								onclick={() => pickPalette(cp.id, cp.name)}
							>
								<span class="card-name">{cp.name}</span>
								{#if cp.description}
									<span class="card-desc">{cp.description}</span>
								{/if}
							</SelectableCard>
							<div class="owned-actions">
								<Button type="button" variant="outline" size="sm" onclick={() => onedit?.(cp)}>
									{m.admin_action_edit()}
								</Button>
								<Button type="button" variant="ghost" size="sm" onclick={() => ondelete?.(cp)}>
									{m.admin_action_delete()}
								</Button>
							</div>
						</div>
					{/each}
				</div>
			</div>
		{/if}
	</section>

	<section class="group">
		<h3 class="group-title">{m.showcase_shell_style_registry_typography()}</h3>
		<div class="card-grid">
			{#each TYPOGRAPHY_REGISTRY as t (t.id)}
				<SelectableCard
					selected={style.typographyId === t.id}
					disabled={style.picking}
					onclick={() => style.pick({ typographyId: t.id, typographyName: t.name }, toast)}
				>
					<span class="card-name">{t.name}</span>
					<span class="card-desc">{t.description}</span>
				</SelectableCard>
			{/each}
		</div>
	</section>

	<section class="group">
		<h3 class="group-title">{m.showcase_shell_style_registry_radius()}</h3>
		<div class="card-grid">
			{#each RADIUS_REGISTRY as r (r.id)}
				<SelectableCard
					selected={style.radiusId === r.id}
					disabled={style.picking}
					onclick={() => style.pick({ radiusId: r.id, radiusName: r.name }, toast)}
				>
					<span class="card-name">{shapeLabels[r.id]?.() ?? r.name}</span>
					<span class="card-desc">{r.description}</span>
				</SelectableCard>
			{/each}
		</div>
	</section>
</div>

<style>
	.picker {
		display: flex;
		flex-direction: column;
		gap: var(--spacing-6);
	}

	.group-title {
		font-size: var(--text-fluid-base);
		font-weight: 600;
		color: var(--color-fg);
		margin-bottom: var(--spacing-3);
	}

	.card-grid {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(11rem, 1fr));
		gap: var(--spacing-3);
	}

	.swatches {
		display: flex;
		align-items: center;
		gap: var(--spacing-2);
		margin-bottom: var(--spacing-1);
	}

	.swatch {
		width: 1rem;
		height: 1rem;
		border-radius: var(--radius-full);
		border: 1px solid var(--color-border);
	}

	.card-name {
		font-size: var(--text-fluid-sm);
		font-weight: 500;
		color: var(--color-fg);
	}

	.card-desc {
		font-size: var(--text-fluid-xs);
		color: var(--color-muted);
	}

	.group-actions {
		display: flex;
		justify-content: flex-end;
		margin-top: var(--spacing-3);
	}

	.owned {
		margin-top: var(--spacing-4);
	}

	.owned-title {
		font-size: var(--text-fluid-sm);
		font-weight: 600;
		color: var(--color-fg);
		margin-bottom: var(--spacing-3);
	}

	.owned-list {
		display: flex;
		flex-direction: column;
		gap: var(--spacing-2);
	}

	.owned-row {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--spacing-4);
		padding: var(--spacing-2) var(--spacing-3);
		border: 2px solid var(--color-border);
		border-radius: var(--radius-md);
		background: var(--surface-1);
	}

	.owned-row.selected {
		border-color: var(--color-primary);
		background: var(--color-primary-container);
	}

	.owned-actions {
		display: flex;
		align-items: center;
		gap: var(--spacing-2);
		flex-shrink: 0;
	}

	@media (max-width: 480px) {
		.owned-row {
			flex-direction: column;
			align-items: stretch;
			gap: var(--spacing-2);
		}
	}
</style>
