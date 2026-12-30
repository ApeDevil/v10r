<script lang="ts">
import { FormField, SignInNotice } from '#lib/components/composites/index.ts';
import { Button, Dialog, RadioGroup, Textarea } from '#lib/components/primitives/index.ts';
import * as m from '#lib/paraglide/messages.js';
import { reportReasonLabel } from '#lib/tribe/report-reason-label.ts';
import {
	REPORT_NOTE_MAX_LENGTH,
	TRIBE_REPORT_REASONS,
	type TribeReportReason,
	type TribeReportTarget,
} from '#lib/tribe/reporting.ts';
import type { TribeSeed } from '#lib/tribe/seed.ts';
import { usedTribeFetch } from '../tribe-fetch.ts';

type Outcome = 'sent' | 'already_reported' | 'signed_out' | 'rate_limited' | 'gone' | 'failed';

interface Props {
	open: boolean;
	seed: TribeSeed;
	target: TribeReportTarget;
	title: string;
	isSignedOut?: boolean;
	refresh: () => Promise<void>;
}

let { open = $bindable(), seed, target, title, isSignedOut = false, refresh }: Props = $props();
const tribeFetch = usedTribeFetch();

let reason = $state<TribeReportReason | ''>('');
let note = $state('');
let sending = $state(false);
let outcome = $state<Outcome | null>(null);

const isFinal = $derived(outcome === 'sent' || outcome === 'already_reported' || outcome === 'gone');
const outcomeText = $derived.by(() => {
	if (outcome === 'sent') return m.tribe_reporting_report_sent();
	if (outcome === 'already_reported') return m.tribe_reporting_already_reported();
	if (outcome === 'gone') return m.tribe_reporting_gone();
	if (outcome === 'rate_limited') return m.errors_rate_limited();
	return outcome === 'failed' ? m.tribe_reporting_failed() : '';
});

function outcomeOf(status: number): Outcome {
	if (status === 401) return 'signed_out';
	if (status === 429) return 'rate_limited';
	return status === 404 || status === 409 ? 'gone' : 'failed';
}

async function send(event: SubmitEvent) {
	event.preventDefault();
	if (!reason || sending) return;
	sending = true;
	outcome = null;
	try {
		const response = await tribeFetch('/api/tribe/reports', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ seed, target, reason, note: note.trim() || undefined }),
		});
		if (response.ok) {
			const { data } = (await response.json()) as { data: { alreadyReported: boolean } };
			outcome = data.alreadyReported ? 'already_reported' : 'sent';
		} else {
			outcome = outcomeOf(response.status);
		}
	} catch {
		outcome = 'failed';
	} finally {
		sending = false;
	}
}

async function afterClosing() {
	if (!isFinal) return;
	outcome = null;
	reason = '';
	note = '';
	await refresh();
}
</script>

<Dialog bind:open {title} description={isFinal ? undefined : m.tribe_reporting_report_lede()} onclosed={afterClosing}>
	{#if isSignedOut || outcome === 'signed_out'}
		<SignInNotice />
	{:else}
		{#if !isFinal}
			<form class="flex flex-col gap-4" onsubmit={send}>
				<RadioGroup
					legend={m.tribe_reporting_reason_legend()}
					options={TRIBE_REPORT_REASONS.map((value) => ({ value, label: reportReasonLabel(value) }))}
					bind:value={reason}
					required
				/>
				{#if reason === 'child_safety'}
					<p class="m-0 text-fluid-sm text-fg">{m.tribe_reporting_child_safety_hint()}</p>
				{/if}
				<FormField label={m.tribe_reporting_note_label()}>
					{#snippet children({ fieldId })}
						<Textarea id={fieldId} bind:value={note} maxlength={REPORT_NOTE_MAX_LENGTH} rows={3} />
					{/snippet}
				</FormField>
				<Button type="submit" icon="i-lucide-flag" disabled={!reason}>
					{m.tribe_reporting_send_report()}
				</Button>
			</form>
		{/if}
		<p class="m-0 text-fluid-sm" class:sr-only={!outcomeText} role="status">{outcomeText}</p>
	{/if}
</Dialog>
