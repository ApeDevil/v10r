<script lang="ts">
import { FormField } from '#lib/components/composites/index.ts';
import { Button, Dialog, Spinner, Textarea } from '#lib/components/primitives/index.ts';
import * as m from '#lib/paraglide/messages.js';
import { reportReasonLabel } from '#lib/tribe/report-reason-label.ts';
import { APPEAL_MAX_LENGTH, type AuthorDecisionNotice, type TribeContentTarget } from '#lib/tribe/reporting.ts';
import { usedTribeFetch } from '../tribe-fetch.ts';

interface Props {
	open: boolean;
	target: TribeContentTarget;
	title: string;
	refresh: () => Promise<void>;
}

let { open = $bindable(), target, title, refresh }: Props = $props();
const tribeFetch = usedTribeFetch();

let notice = $state<AuthorDecisionNotice | null>(null);
let appeal = $state('');
let sending = $state(false);
let problem = $state<string | null>(null);
let isOutdated = $state(false);

const whatHappened = $derived.by(() => {
	if (!notice) return '';
	if (notice.isAutomatic) return m.tribe_reporting_hidden_by_reports();
	return notice.type === 'remove' ? m.tribe_reporting_removed_by_person() : m.tribe_reporting_hidden_by_person();
});

const problemOf = (status: number) =>
	status === 429
		? m.errors_rate_limited()
		: status === 404 || status === 409
			? m.tribe_reporting_gone()
			: m.tribe_reporting_failed();

async function load() {
	notice = null;
	problem = null;
	try {
		const response = await tribeFetch(`/api/tribe/decisions?${new URLSearchParams({ ...target })}`);
		if (response.ok) notice = ((await response.json()) as { data: AuthorDecisionNotice }).data;
		else {
			problem = problemOf(response.status);
			isOutdated = response.status === 404;
		}
	} catch {
		problem = m.tribe_reporting_failed();
	}
}

$effect(() => {
	if (open) void load();
});

async function send(event: SubmitEvent) {
	event.preventDefault();
	if (!notice || !appeal.trim() || sending) return;
	sending = true;
	problem = null;
	try {
		const response = await tribeFetch('/api/tribe/appeals', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ decisionId: notice.decisionId, appeal }),
		});
		if (response.ok) {
			notice = { ...notice, appeal: 'open' };
			appeal = '';
		} else if (response.status === 409) {
			await load();
		} else {
			problem = problemOf(response.status);
		}
	} catch {
		problem = m.tribe_reporting_failed();
	} finally {
		sending = false;
	}
}

async function afterClosing() {
	if (!isOutdated) return;
	isOutdated = false;
	await refresh();
}
</script>

<Dialog bind:open {title} onclosed={afterClosing}>
	{#if notice}
		<p class="m-0 text-fluid-sm">{whatHappened}</p>
		<dl class="m-0 flex flex-col gap-2 text-fluid-sm">
			{#if notice.reason}
				<div>
					<dt class="text-muted">{m.tribe_reporting_reason_term()}</dt>
					<dd class="m-0">{reportReasonLabel(notice.reason)}</dd>
				</div>
			{/if}
			{#if notice.explanation}
				<div>
					<dt class="text-muted">{m.tribe_reporting_explanation_term()}</dt>
					<dd class="m-0 whitespace-pre-wrap">{notice.explanation}</dd>
				</div>
			{/if}
		</dl>
		{#if notice.appeal === 'available'}
			<form class="flex flex-col gap-4" onsubmit={send}>
				<FormField label={m.tribe_reporting_appeal_label()} description={m.tribe_reporting_appeal_once()} required>
					{#snippet children({ fieldId, describedBy })}
						<Textarea
							id={fieldId}
							aria-describedby={describedBy}
							bind:value={appeal}
							maxlength={APPEAL_MAX_LENGTH}
							rows={4}
							required
						/>
					{/snippet}
				</FormField>
				<Button type="submit" icon="i-lucide-scale" disabled={!appeal.trim()}>
					{m.tribe_reporting_send_appeal()}
				</Button>
			</form>
		{/if}
	{:else if !problem}
		<Spinner />
	{/if}
	<p class="m-0 text-fluid-sm" role="status">
		{#if notice?.appeal === 'open'}{m.tribe_reporting_appeal_open()}{:else if notice?.appeal === 'settled'}{m.tribe_reporting_appeal_settled()}{/if}
	</p>
	{#if problem}<p class="m-0 text-fluid-sm text-error" role="alert">{problem}</p>{/if}
</Dialog>
