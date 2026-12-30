<script lang="ts">
import { IconButton } from '#lib/components/primitives/index.ts';
import * as m from '#lib/paraglide/messages.js';
import type { TribePostStatus } from '#lib/tribe/discussion.ts';
import type { TribeContentTarget } from '#lib/tribe/reporting.ts';
import type { TribeSeed } from '#lib/tribe/seed.ts';
import DecisionNoticeDialog from './DecisionNoticeDialog.svelte';
import ReportDialog from './ReportDialog.svelte';

interface Props {
	seed: TribeSeed;
	target: TribeContentTarget;
	isOwn: boolean;
	status: TribePostStatus;
	refresh: () => Promise<void>;
}

let { seed, target, isOwn, status, refresh }: Props = $props();

let open = $state(false);

const reportLabel = $derived(
	target.kind === 'post' ? m.tribe_reporting_report_post() : m.tribe_reporting_report_critique(),
);
const noticeLabel = $derived(status === 'removed' ? m.tribe_reporting_why_removed() : m.tribe_reporting_why_hidden());
</script>

{#if isOwn && status !== 'visible'}
	<IconButton icon="i-lucide-circle-help" label={noticeLabel} title={noticeLabel} onclick={() => (open = true)} />
	<DecisionNoticeDialog bind:open {target} title={noticeLabel} {refresh} />
{:else if !isOwn && status === 'visible'}
	<IconButton icon="i-lucide-flag" label={reportLabel} title={reportLabel} onclick={() => (open = true)} />
	<ReportDialog bind:open {seed} {target} title={reportLabel} {refresh} />
{/if}
