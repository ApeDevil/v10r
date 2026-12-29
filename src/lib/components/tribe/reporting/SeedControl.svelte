<script lang="ts">
import { Button } from '#lib/components/primitives/index.ts';
import * as m from '#lib/paraglide/messages.js';
import type { SeedControlProps } from '#lib/tribe/action-control.ts';
import ReportDialog from './ReportDialog.svelte';

let { seed, opening, refresh }: SeedControlProps = $props();

let open = $state(false);
</script>

<Button variant="ghost" size="sm" icon="i-lucide-flag" onclick={() => (open = true)}>
	{m.tribe_reporting_report_seed()}
</Button>
<ReportDialog
	bind:open
	{seed}
	target={{ kind: 'seed' }}
	title={m.tribe_reporting_report_seed()}
	isSignedOut={opening.viewer === null}
	{refresh}
/>
