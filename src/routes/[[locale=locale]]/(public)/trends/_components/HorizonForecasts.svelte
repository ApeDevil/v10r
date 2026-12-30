<script lang="ts">
import { Badge } from '#lib/components/primitives/index.ts';
import { filledCopy } from '#lib/i18n/resolved-copy.ts';
import type { TrendForecast } from '#lib/server/trends/index.ts';
import { type DateWindow, overlaps, shareOfPeriod, statusOn } from '#lib/trends/trend-horizon.ts';
import type { TrendsCopy } from '../page-copy.ts';
import { dayText } from './day-text.ts';

interface Props {
	forecasts: TrendForecast[];
	period: DateWindow;
	today: string;
	copy: TrendsCopy;
	locale: string;
}

let { forecasts, period, today, copy, locale }: Props = $props();

const rangeText = ({ earliest, latest }: DateWindow) =>
	filledCopy(copy.range, { from: dayText(earliest, locale), to: dayText(latest, locale) });

const listed = $derived(
	forecasts
		.map((forecast) => ({
			...forecast,
			status: statusOn(forecast.status, forecast.original.forecast.latest, today),
			first: forecast.original.forecast,
			share: shareOfPeriod(forecast.latest, period),
		}))
		.filter(({ status, latest }) => (status === 'pending' || status === 'unresolved') && overlaps(latest, period)),
);
</script>

{#if listed.length === 0}
	<p class="empty">{copy.horizonEmpty}</p>
{:else}
	<ul>
		{#each listed as { id, trend, title, latest, first, status, share } (id)}
			<li>
				<p class="statement" lang="en">{latest.statement}</p>
				<p class="window">
					<span>{rangeText(latest)}</span>
					<Badge variant="muted">{copy.confidence[latest.confidence]}</Badge>
					{#if status === 'unresolved'}<Badge variant="warning">{copy.status.unresolved}</Badge>{/if}
				</p>
				<div class="track" aria-hidden="true" data-beyond={latest.latest > period.latest ? 'true' : undefined}>
					<span style:left="{share.from * 100}%" style:width="{(share.to - share.from) * 100}%"></span>
				</div>
				{#if latest.latest > period.latest}<p class="note">{copy.windowBeyond}</p>{/if}
				{#if first.earliest !== latest.earliest || first.latest !== latest.latest}
					<p class="note">
						{filledCopy(copy.windowMoved, {
							from: dayText(first.earliest, locale),
							to: dayText(first.latest, locale),
						})}
					</p>
				{/if}
				<p lang="en">{latest.basis}</p>
				<p><a href="#{trend}" lang="en">{title}</a></p>
			</li>
		{/each}
	</ul>
{/if}

<style>
	ul {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(min(100%, 24rem), 1fr));
		gap: var(--spacing-4);
		margin: 0;
		padding: 0;
		list-style: none;
	}
	li {
		display: grid;
		gap: var(--spacing-2);
		align-content: start;
		padding: var(--spacing-4);
		border: 1px solid var(--color-border);
		border-radius: var(--radius-md);
		background: var(--surface-1);
		font-size: var(--text-sm);
	}
	p {
		margin: 0;
	}
	.statement {
		font-size: var(--text-base);
		font-weight: 600;
		color: var(--color-heading);
	}
	.window {
		display: flex;
		flex-wrap: wrap;
		gap: var(--spacing-1) var(--spacing-3);
		align-items: center;
	}
	.track {
		position: relative;
		height: 0.6rem;
		border-radius: 2px;
		background: color-mix(in srgb, var(--color-fg) 10%, transparent);
	}
	.track span {
		position: absolute;
		inset-block: 0;
		min-width: 4px;
		border-radius: 2px;
		background: var(--color-primary);
	}
	.track[data-beyond] span {
		border-start-end-radius: 0;
		border-end-end-radius: 0;
		background: linear-gradient(
			to right,
			var(--color-primary) 60%,
			color-mix(in srgb, var(--color-primary) 25%, transparent)
		);
	}
	.note,
	.empty {
		color: var(--color-muted);
	}
	a {
		color: var(--color-primary);
	}
</style>
