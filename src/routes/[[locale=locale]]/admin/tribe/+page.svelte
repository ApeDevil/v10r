<script lang="ts">
import { Card } from '#lib/components/composites/index.ts';
import { Stack } from '#lib/components/layout/index.ts';
import { Button, Tag } from '#lib/components/primitives/index.ts';
import { formatRelative } from '#lib/i18n/index.ts';
import * as m from '#lib/paraglide/messages.js';
import { reportReasonLabel } from '#lib/tribe/report-reason-label.ts';
import { page } from '$app/state';
import DecisionDialog from './_sections/DecisionDialog.svelte';
import { contentStatusLabel, decisionTypeLabel, targetKindLabel } from './_sections/review-labels.ts';
import type { PageProps } from './$types';

let { data }: PageProps = $props();

type Case = PageProps['data']['cases'][number];

let deciding = $state<Case | null>(null);
let dialogOpen = $state(false);

const ago = (moment: string) => formatRelative(new Date(moment), page.data.locale);

function decide(reviewCase: Case) {
	deciding = reviewCase;
	dialogOpen = true;
}
</script>

<Stack gap="6">
	<header>
		<h1 class="page-title">{m.admin_tribe_title()}</h1>
		<p class="page-lede">{m.admin_tribe_lede()}</p>
	</header>

	{#if data.cases.length === 0}
		<Card><p class="empty">{m.admin_tribe_empty()}</p></Card>
	{/if}

	<ul class="cases">
		{#each data.cases as reviewCase (reviewCase.key)}
			<li>
				<Card>
					<div class="case">
						<div class="facts">
							<strong>{targetKindLabel(reviewCase.target)}</strong>
							<code>{reviewCase.seed.type}/{reviewCase.seed.id}</code>
							{#if reviewCase.isUrgent}<Tag variant="error" size="sm">{m.admin_tribe_urgent()}</Tag>{/if}
							{#if reviewCase.appeal}<Tag variant="default" size="sm">{m.admin_tribe_appealed()}</Tag>{/if}
							{#if reviewCase.content}
								<Tag variant="secondary" size="sm">{contentStatusLabel(reviewCase.content)}</Tag>
							{/if}
						</div>

						{#if reviewCase.content}
							<figure>
								<figcaption>{reviewCase.content.authorName}</figcaption>
								{#if reviewCase.content.text}<blockquote>{reviewCase.content.text}</blockquote>{/if}
							</figure>
						{/if}

						{#if reviewCase.appeal}
							<section>
								<h2>{m.admin_tribe_appealed()} · {ago(reviewCase.appeal.appealedAt)}</h2>
								<p class="words">{reviewCase.appeal.text}</p>
							</section>
						{/if}

						{#if reviewCase.reportCount > 0}
							<section>
								<h2>{m.admin_tribe_reports({ count: reviewCase.reportCount })}</h2>
								<ul class="lines">
									{#each reviewCase.reports as report, index (index)}
										<li>
											{reportReasonLabel(report.reason)} · {ago(report.createdAt)}
											{#if report.note}<p class="words">{report.note}</p>{/if}
										</li>
									{/each}
								</ul>
								{#if reviewCase.reportCount > reviewCase.reports.length}
									<p class="muted">{m.admin_tribe_reports_older({ count: reviewCase.reports.length })}</p>
								{/if}
							</section>
						{/if}

						{#if reviewCase.decisions.length > 0}
							<section>
								<h2>{m.admin_tribe_history()}</h2>
								<ul class="lines">
									{#each reviewCase.decisions as decision, index (index)}
										<li>
											{decisionTypeLabel(decision.type)} · {ago(decision.decidedAt)} ·
											{decision.isAutomatic
												? m.admin_tribe_automatic()
												: (decision.decidedBy ?? m.admin_tribe_erased_person())}
											{#if decision.reason}· {reportReasonLabel(decision.reason)}{/if}
											{#if decision.explanation}<p class="words">{decision.explanation}</p>{/if}
										</li>
									{/each}
								</ul>
							</section>
						{/if}

						<Button variant="outline" size="sm" icon="i-lucide-gavel" onclick={() => decide(reviewCase)}>
							{m.admin_tribe_decide()}
						</Button>
					</div>
				</Card>
			</li>
		{/each}
	</ul>

	{#if data.hasMore}<p class="muted">{m.admin_tribe_more()}</p>{/if}

	{#if deciding}
		{#key deciding}<DecisionDialog bind:open={dialogOpen} reviewCase={deciding} />{/key}
	{/if}
</Stack>

<style>
	.page-title {
		margin: 0 0 var(--spacing-1) 0;
		font-size: var(--text-fluid-2xl, 1.5rem);
		font-weight: 600;
	}

	.page-lede {
		margin: 0;
		color: var(--color-muted);
		font-size: var(--text-fluid-sm);
	}

	.cases,
	.lines {
		display: flex;
		flex-direction: column;
		margin: 0;
		padding: 0;
		list-style: none;
	}

	.cases {
		gap: var(--spacing-4);
	}

	.lines {
		gap: var(--spacing-2);
	}

	.case {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: var(--spacing-4);
		font-size: var(--text-fluid-sm);
		overflow-wrap: anywhere;
	}

	.facts {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--spacing-2);
	}

	h2 {
		margin: 0 0 var(--spacing-1) 0;
		font-size: var(--text-fluid-sm);
		font-weight: 600;
	}

	figure,
	blockquote {
		margin: 0;
	}

	figcaption,
	.muted {
		margin: 0;
		color: var(--color-muted);
	}

	blockquote {
		padding-left: var(--spacing-3);
		border-left: 2px solid var(--color-border);
		white-space: pre-wrap;
	}

	.words {
		margin: var(--spacing-1) 0 0 0;
		white-space: pre-wrap;
	}

	.empty {
		margin: 0;
		padding: var(--spacing-4);
		text-align: center;
		color: var(--color-muted);
	}
</style>
