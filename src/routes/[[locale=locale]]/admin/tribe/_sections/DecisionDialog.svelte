<script lang="ts">
import { untrack } from 'svelte';
import { apiFetch } from '#lib/api.ts';
import { FormField } from '#lib/components/composites/index.ts';
import { Button, Dialog, RadioGroup, Textarea } from '#lib/components/primitives/index.ts';
import * as m from '#lib/paraglide/messages.js';
import { getToast } from '#lib/state/toast.svelte.ts';
import { reportReasonLabel } from '#lib/tribe/report-reason-label.ts';
import { DECISION_EXPLANATION_MAX_LENGTH, TRIBE_REPORT_REASONS, type TribeReportReason } from '#lib/tribe/reporting.ts';
import { invalidateAll } from '$app/navigation';
import type { PageData } from '../$types';
import { type ContentDecisionType, decisionsFor, decisionTypeLabel } from './review-labels.ts';

interface Props {
	open: boolean;
	reviewCase: PageData['cases'][number];
}

let { open = $bindable(), reviewCase }: Props = $props();

const toast = getToast();

let type = $state<ContentDecisionType | ''>('');
let reason = $state<TribeReportReason | ''>(
	untrack(
		() => reviewCase.reports[0]?.reason ?? reviewCase.decisions.find((decision) => decision.reason)?.reason ?? '',
	),
);
let explanation = $state('');
let saving = $state(false);
let problem = $state('');

const needsReason = $derived(type === 'hide' || type === 'remove');
const isComplete = $derived(!!type && !!explanation.trim() && (!needsReason || !!reason));

async function save(event: SubmitEvent) {
	event.preventDefault();
	if (!isComplete || saving) return;
	saving = true;
	problem = '';
	try {
		const response = await apiFetch('/api/admin/tribe/decisions', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({
				seed: reviewCase.seed,
				target: reviewCase.target,
				type,
				reason: needsReason ? reason : undefined,
				explanation,
			}),
		});
		const isOutdated = response.status === 404 || response.status === 409;
		if (!response.ok && !isOutdated) {
			problem = response.status === 429 ? m.errors_rate_limited() : m.tribe_reporting_failed();
			return;
		}
		if (isOutdated) toast?.info(m.admin_tribe_outdated());
		else toast?.success(m.admin_tribe_saved());
		open = false;
		await invalidateAll();
	} catch {
		problem = m.tribe_reporting_failed();
	} finally {
		saving = false;
	}
}
</script>

<Dialog bind:open title={m.admin_tribe_decide_title()}>
	<form class="flex flex-col gap-4" onsubmit={save}>
		<RadioGroup
			legend={m.admin_tribe_choice()}
			options={decisionsFor(reviewCase.content).map((value) => ({ value, label: decisionTypeLabel(value) }))}
			bind:value={type}
			required
		/>
		{#if needsReason}
			<RadioGroup
				legend={m.tribe_reporting_reason_term()}
				options={TRIBE_REPORT_REASONS.map((value) => ({ value, label: reportReasonLabel(value) }))}
				bind:value={reason}
				required
			/>
		{/if}
		<FormField label={m.admin_tribe_explanation()} description={m.admin_tribe_explanation_hint()} required>
			{#snippet children({ fieldId, describedBy })}
				<Textarea
					id={fieldId}
					aria-describedby={describedBy}
					bind:value={explanation}
					maxlength={DECISION_EXPLANATION_MAX_LENGTH}
					rows={4}
					required
				/>
			{/snippet}
		</FormField>
		{#if problem}<p class="m-0 text-fluid-sm text-error" role="alert">{problem}</p>{/if}
		<Button type="submit" icon="i-lucide-gavel" disabled={!isComplete || saving}>{m.admin_tribe_save()}</Button>
	</form>
</Dialog>
