<script lang="ts">
import { Button } from '#lib/components/primitives/button/index.ts';
import { Switch } from '#lib/components/primitives/switch/index.ts';
import * as m from '#lib/paraglide/messages.js';
import type { ConsentTier } from '#lib/state/consent.svelte.ts';

interface Props {
	analyticsOn: boolean;
	onsave: (tier: ConsentTier) => void;
}

let { analyticsOn = $bindable(), onsave }: Props = $props();
</script>

<div class="customize-panel">
	<div class="customize-row">
		<Switch disabled checked={true} label={m.consent_tier_necessary()} size="sm" />
		<span class="customize-desc">{m.consent_tier_necessary_desc()}</span>
	</div>
	<div class="customize-row">
		<Switch bind:checked={analyticsOn} label={m.consent_tier_analytics()} size="sm" />
		<span class="customize-desc">{m.consent_tier_analytics_desc()}</span>
	</div>
	<Button variant="outline" size="sm" onclick={() => onsave(analyticsOn ? 'analytics' : 'necessary')}>
		{m.consent_banner_save()}
	</Button>
</div>

<style>
	.customize-panel {
		display: flex;
		flex-direction: column;
		gap: var(--spacing-3);
		margin-top: var(--spacing-4);
		padding-top: var(--spacing-4);
		border-top: 1px solid var(--color-border);
	}

	.customize-row {
		display: flex;
		align-items: center;
		gap: var(--spacing-3);
	}

	.customize-desc {
		font-size: var(--text-fluid-xs);
		color: var(--color-muted);
	}
</style>
