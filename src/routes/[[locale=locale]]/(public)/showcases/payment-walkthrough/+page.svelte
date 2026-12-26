<script lang="ts">
import Alert from '#lib/components/composites/alert/Alert.svelte';
import Card from '#lib/components/composites/card/Card.svelte';
import ShowcaseLayout from '#lib/components/composites/showcase-layout/ShowcaseLayout.svelte';
import Button from '#lib/components/primitives/button/Button.svelte';
import RadioGroup from '#lib/components/primitives/radio-group/RadioGroup.svelte';
import type { WalkthroughActor } from '#lib/showcases/payment-walkthrough/payment-walkthrough.ts';
import { getShowcaseCard } from '../showcases';

let { data } = $props();

const PLAY_INTERVAL_MS = 2400;

const card = getShowcaseCard('/showcases/payment-walkthrough');
const walkthrough = $derived(data.walkthrough);
const copy = $derived(walkthrough.copy);

let scenarioId = $state('success');
let index = $state(0);
let playing = $state(false);
let list = $state<HTMLOListElement>();

const scenario = $derived(walkthrough.scenarios.find((entry) => entry.id === scenarioId) ?? walkthrough.scenarios[0]);
const last = $derived(scenario.steps.length - 1);
const step = $derived(scenario.steps[Math.min(index, last)]);
const column = $derived(Object.fromEntries(walkthrough.actors.map((actor, position) => [actor.id, position + 1])));
const names = $derived(Object.fromEntries(walkthrough.actors.map((actor) => [actor.id, actor.name])));
const knowledge = $derived(
	walkthrough.actors.map((actor) => ({
		actor,
		facts: scenario.steps
			.slice(0, index + 1)
			.map((entry, position) => ({ position, entry }))
			.filter(({ entry }) => entry.to === actor.id),
	})),
);
const scenarioOptions = $derived(walkthrough.scenarios.map((entry) => ({ value: entry.id, label: entry.label })));
const counter = $derived(copy.step_of.replace('{n}', String(index + 1)).replace('{total}', String(last + 1)));

function span(from: WalkthroughActor, to: WalkthroughActor): string {
	const a = column[from];
	const b = column[to];
	return `grid-column: ${Math.min(a, b)} / ${Math.max(a, b) + 1}; --lanes: ${Math.abs(a - b) + 1}`;
}

function direction(from: WalkthroughActor, to: WalkthroughActor): 'self' | 'right' | 'left' {
	if (from === to) return 'self';
	return column[from] < column[to] ? 'right' : 'left';
}

function choose() {
	index = 0;
	playing = false;
}

function play() {
	if (index >= last) index = 0;
	playing = true;
}

function replay() {
	index = 0;
	playing = true;
}

function reset() {
	scenarioId = 'success';
	index = 0;
	playing = false;
}

$effect(() => {
	if (!playing) return;
	const timer = setInterval(() => {
		if (index < last) index += 1;
		if (index >= last) playing = false;
	}, PLAY_INTERVAL_MS);
	return () => clearInterval(timer);
});

$effect(() => {
	const row = list?.children[index] as HTMLElement | undefined;
	if (!list || !row) return;
	const smooth = !matchMedia('(prefers-reduced-motion: reduce)').matches;
	list.scrollTo({
		top: row.offsetTop - (list.clientHeight - row.offsetHeight) / 2,
		behavior: smooth ? 'smooth' : 'auto',
	});
});
</script>

<ShowcaseLayout {card}>
	<div class="page">
		<Alert variant="warning" title={copy.banner_title} description={copy.banner_body} />

		<p class="lede">{copy.lede}</p>

		<Card>
			<div class="controls">
				<RadioGroup
					legend={copy.scenario_legend}
					orientation="horizontal"
					options={scenarioOptions}
					bind:value={scenarioId}
					onchange={choose}
				/>
				<p class="summary">{scenario.summary}</p>
				<div class="buttons">
					<Button variant="outline" size="sm" onclick={() => (index -= 1)} disabled={index === 0}>
						{copy.previous}
					</Button>
					<Button size="sm" onclick={() => (index += 1)} disabled={index >= last}>{copy.next}</Button>
					{#if playing}
						<Button variant="outline" size="sm" onclick={() => (playing = false)}>{copy.pause}</Button>
					{:else}
						<Button variant="outline" size="sm" onclick={play}>{copy.play}</Button>
					{/if}
					<Button variant="outline" size="sm" onclick={replay}>{copy.replay}</Button>
					<Button variant="ghost" size="sm" onclick={reset}>{copy.reset}</Button>
					<span class="counter">{counter}</span>
				</div>
			</div>
		</Card>

		<section class="sequence" aria-labelledby="payment-sequence">
			<h2 id="payment-sequence">{copy.sequence_heading}</h2>
			<div class="lanes" aria-hidden="true">
				{#each walkthrough.actors as actor}
					<span class="lane" data-actor={actor.id}>
						<strong>{actor.name}</strong>
						<small>{actor.role}</small>
					</span>
				{/each}
			</div>
			<ol class="messages" bind:this={list}>
				{#each scenario.steps as entry, position}
					<li
						class="message"
						class:current={position === index}
						class:upcoming={position > index}
						aria-current={position === index ? 'step' : undefined}
					>
						<span class="route">{names[entry.from]} → {names[entry.to]}:</span>
						<span class="arrow" data-direction={direction(entry.from, entry.to)} style={span(entry.from, entry.to)}>
							<span class="label">{entry.label}</span>
						</span>
					</li>
				{/each}
			</ol>
		</section>

		<div class="panels">
			<section class="panel step" aria-labelledby="payment-step" aria-live="polite">
				<h2 id="payment-step">{copy.step_heading} <span class="counter">{counter}</span></h2>
				<p class="step-route">{names[step.from]} → {names[step.to]}</p>
				<p class="step-label">{step.label}</p>
				<p>{step.detail}</p>
				{#if step.check}
					<dl class="check">
						<dt>{copy.check_simulated}</dt>
						<dd>{step.check.simulated}</dd>
						<dt>{copy.check_real}</dt>
						<dd>{step.check.real}</dd>
					</dl>
				{/if}
			</section>

			<section class="panel state" class:changed={step.changed} aria-labelledby="payment-state">
				<h2 id="payment-state">{copy.state_heading}</h2>
				{#if step.changed}<p class="changed-note">{copy.state_changed}</p>{/if}
				{#if step.state.attempts.length === 0}
					<p class="muted">{copy.state_no_attempt}</p>
				{:else}
					<ul class="attempts">
						{#each step.state.attempts as attempt}
							<li>
								<span>{copy.state_attempt.replace('{attempt}', attempt.id)}</span>
								<span class="status" data-status={attempt.status}>{copy[`status_${attempt.status}`]}</span>
							</li>
						{/each}
					</ul>
				{/if}
				<dl class="counts">
					<dt>{copy.state_events}</dt>
					<dd>{step.state.events}</dd>
					<dt>{copy.state_credits}</dt>
					<dd class="credits">{step.state.credits}</dd>
				</dl>
			</section>
		</div>

		<section class="knowledge" aria-labelledby="payment-knowledge">
			<h2 id="payment-knowledge">{copy.knows_heading}</h2>
			<div class="actors">
				{#each knowledge as { actor, facts }}
					<div class="actor" data-actor={actor.id}>
						<h3>{actor.name}</h3>
						{#if facts.length === 0}
							<p class="muted">{copy.knows_nothing}</p>
						{:else}
							<ul>
								{#each facts as { position, entry }}
									<li class:latest={position === index}>{entry.learns}</li>
								{/each}
							</ul>
						{/if}
					</div>
				{/each}
			</div>
		</section>

		<section class="limits" aria-labelledby="payment-limits">
			<h2 id="payment-limits">{copy.limits_heading}</h2>
			<ul>
				{#each walkthrough.limits as limit}
					<li>{limit}</li>
				{/each}
			</ul>
		</section>
	</div>
</ShowcaseLayout>

<style>
	.page {
		display: grid;
		gap: var(--spacing-6);
	}

	h2 {
		font-size: var(--text-fluid-lg);
		margin-block-end: var(--spacing-3);
	}

	h3 {
		font-size: var(--text-fluid-base);
	}

	.lede,
	.summary,
	.muted,
	.counter,
	small {
		color: var(--color-muted);
	}

	.controls {
		display: grid;
		gap: var(--spacing-4);
	}

	.buttons {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--spacing-2);
	}

	.counter {
		font-size: var(--text-fluid-sm);
		font-weight: normal;
	}

	.lanes,
	.message {
		display: grid;
		grid-template-columns: repeat(5, minmax(0, 1fr));
		column-gap: var(--spacing-2);
	}

	.lane {
		display: grid;
		text-align: center;
		padding-block: var(--spacing-2);
		border-block-end: 2px solid var(--color-border);
		font-size: var(--text-fluid-sm);
	}

	.messages {
		position: relative;
		max-block-size: 28rem;
		overflow-y: auto;
		margin: 0;
		padding: 0;
		list-style: none;
		background-image: repeating-linear-gradient(
			to right,
			transparent 0 calc(10% - 1px),
			var(--color-border) calc(10% - 1px) 10%,
			transparent 10% 20%
		);
	}

	.message {
		padding-block: var(--spacing-2);
		border-radius: var(--radius-md);
	}

	.message.upcoming {
		color: var(--color-muted);
	}

	.message.upcoming .arrow {
		--stroke: dashed;
	}

	.message.current {
		--color-muted: var(--color-on-primary-container);
		background: var(--color-primary-container);
		color: var(--color-on-primary-container);
	}

	.route {
		position: absolute;
		inline-size: 1px;
		block-size: 1px;
		overflow: hidden;
		clip-path: inset(50%);
		white-space: nowrap;
	}

	.arrow {
		position: relative;
		display: grid;
		gap: var(--spacing-1);
		padding-block-end: var(--spacing-2);
		font-size: var(--text-fluid-sm);
		text-align: center;
	}

	.arrow::after {
		content: '';
		position: absolute;
		inset-inline: calc(100% / (2 * var(--lanes)));
		inset-block-end: 0;
		border-block-end: 2px var(--stroke, solid) currentcolor;
	}

	.arrow[data-direction='right']::before,
	.arrow[data-direction='left']::before {
		content: '';
		position: absolute;
		inset-block-end: -4px;
		border-block: 5px solid transparent;
	}

	.arrow[data-direction='right']::before {
		inset-inline-end: calc(100% / (2 * var(--lanes)));
		border-inline-start: 8px solid currentcolor;
	}

	.arrow[data-direction='left']::before {
		inset-inline-start: calc(100% / (2 * var(--lanes)));
		border-inline-end: 8px solid currentcolor;
	}

	.arrow[data-direction='self']::after {
		inset-inline: 30%;
		block-size: 0.6rem;
		border: 2px solid currentcolor;
		border-block-start: none;
		border-radius: 0 0 var(--radius-md) var(--radius-md);
	}

	.message.current .arrow::after,
	.message.current .arrow::before {
		color: var(--color-primary);
	}

	.label {
		position: relative;
		justify-self: center;
		padding-inline: var(--spacing-1);
		background: var(--color-bg);
	}

	.message.current .label {
		font-weight: 600;
		background: var(--color-primary-container);
	}

	.panels {
		display: grid;
		gap: var(--spacing-4);
		grid-template-columns: repeat(auto-fit, minmax(min(100%, 20rem), 1fr));
	}

	.panel,
	.actor {
		padding: var(--spacing-4);
		border: 1px solid var(--color-border);
		border-radius: var(--radius-lg);
	}

	.panel {
		display: grid;
		align-content: start;
		gap: var(--spacing-2);
	}

	.state.changed {
		border-color: var(--color-primary);
	}

	.changed-note {
		color: var(--color-primary);
		font-size: var(--text-fluid-sm);
	}

	.step-route {
		color: var(--color-muted);
		font-size: var(--text-fluid-sm);
	}

	.step-label {
		font-weight: 600;
	}

	.check {
		display: grid;
		gap: var(--spacing-1);
		padding: var(--spacing-3);
		border-inline-start: 3px solid var(--color-warning);
		background: var(--color-warning-bg);
	}

	.check dt,
	.counts dt {
		font-size: var(--text-fluid-sm);
		color: var(--color-muted);
	}

	.check dd {
		margin: 0 0 var(--spacing-2);
	}

	.attempts {
		display: grid;
		gap: var(--spacing-1);
		padding: 0;
		list-style: none;
	}

	.attempts li {
		display: flex;
		justify-content: space-between;
		gap: var(--spacing-3);
	}

	.status {
		font-weight: 600;
	}

	.status[data-status='paid'] {
		color: var(--color-success);
	}

	.status[data-status='expired'] {
		color: var(--color-muted);
	}

	.counts {
		display: grid;
		grid-template-columns: 1fr auto;
		gap: var(--spacing-1) var(--spacing-3);
		margin: 0;
	}

	.counts dd {
		margin: 0;
		font-weight: 600;
		text-align: end;
	}

	.actors {
		display: grid;
		gap: var(--spacing-3);
		grid-template-columns: repeat(auto-fit, minmax(min(100%, 12rem), 1fr));
	}

	.actor ul,
	.limits ul {
		display: grid;
		gap: var(--spacing-1);
		padding-inline-start: var(--spacing-4);
	}

	.actor li {
		font-size: var(--text-fluid-sm);
		color: var(--color-muted);
	}

	.actor li.latest {
		color: var(--color-fg);
		font-weight: 600;
	}

	@media (max-width: 40rem) {
		.lanes {
			display: none;
		}

		.messages {
			background-image: none;
		}

		.message {
			display: block;
			padding-inline: var(--spacing-2);
		}

		.route {
			position: static;
			inline-size: auto;
			block-size: auto;
			clip-path: none;
			white-space: normal;
			display: block;
			font-size: var(--text-fluid-xs);
			color: var(--color-muted);
		}

		.arrow {
			text-align: start;
			padding-block-end: 0;
		}

		.label,
		.message.current .label {
			justify-self: start;
			padding-inline: 0;
			background: none;
		}

		.arrow::after,
		.arrow::before {
			display: none;
		}
	}

	@media (prefers-reduced-motion: no-preference) {
		.message,
		.state {
			transition:
				background-color var(--duration-normal) var(--ease-default),
				opacity var(--duration-normal) var(--ease-default),
				border-color var(--duration-normal) var(--ease-default);
		}
	}
</style>
