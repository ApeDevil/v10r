<script lang="ts" generics="Attack extends string, Protection extends string">
import type { Snippet } from 'svelte';
import Button from '#lib/components/primitives/button/Button.svelte';
import SelectableCard from '#lib/components/primitives/selectable-card/SelectableCard.svelte';
import Switch from '#lib/components/primitives/switch/Switch.svelte';
import { filledCopy } from '#lib/i18n/resolved-copy.ts';
import type { AttackStep, AttackVerdict } from '#lib/showcases/crossings/attack-report.ts';
import type { PageData } from '../$types';

interface Props {
	attacks: { attack: Attack; icon: string; question: string; protections: readonly Protection[] }[];
	/** Names attacks, protections and events besides the fixed words. */
	words: PageData['copy']['attack'] & { target: string; unsupported: string } & Record<string, string>;
	perform: (attack: Attack, protections: ReadonlySet<Protection>) => AsyncGenerator<AttackStep, AttackVerdict>;
	busy?: boolean;
	scene?: Snippet;
}

let { attacks, words, perform, busy = $bindable(false), scene }: Props = $props();

const STEP_PAUSE_MS = 700;
const ACTOR_ICONS = { you: 'i-lucide-user', attacker: 'i-lucide-venetian-mask', target: 'i-lucide-shield' };
const VERDICT_ICONS = { worked: 'i-lucide-triangle-alert', limited: 'i-lucide-clock', failed: 'i-lucide-shield-check' };

// svelte-ignore state_referenced_locally
let picked = $state<Attack>(attacks[0].attack);
let switchedOn = $state.raw<ReadonlySet<Protection>>(new Set());
let steps = $state.raw<AttackStep[]>([]);
let verdict = $state<AttackVerdict | null>(null);
let unsupported = $state(false);
const shown = $derived(attacks.find(({ attack }) => attack === picked) ?? attacks[0]);

function forget() {
	steps = [];
	verdict = null;
}

function pick(attack: Attack) {
	picked = attack;
	forget();
}

function protect(protection: Protection, on: boolean) {
	const next = new Set(switchedOn);
	if (on) next.add(protection);
	else next.delete(protection);
	switchedOn = next;
	forget();
}

async function run() {
	forget();
	busy = true;
	const pause = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : STEP_PAUSE_MS;
	try {
		const performance = perform(shown.attack, switchedOn);
		let step = await performance.next();
		while (!step.done) {
			steps = [...steps, step.value];
			await new Promise((resume) => setTimeout(resume, pause));
			step = await performance.next();
		}
		verdict = step.value;
	} catch {
		unsupported = true;
	} finally {
		busy = false;
	}
}
</script>

<div class="attacks" role="group" aria-label={words.pick}>
	{#each attacks as { attack, icon, question } (attack)}
		<SelectableCard selected={attack === shown.attack} disabled={busy} onclick={() => pick(attack)}>
			<span class="named"><span class="{icon} icon" aria-hidden="true"></span><strong>{words[attack]}</strong></span>
			<span class="question">{question}</span>
		</SelectableCard>
	{/each}
</div>

<div class="bench">
	{#if scene}{@render scene()}{/if}
	<div class="controls">
		<div class="protections" role="group" aria-label={words.protection}>
			<span class="protection-heading"><span class="i-lucide-shield icon" aria-hidden="true"></span>{words.protection}</span>
			{#each shown.protections as protection (protection)}
				<Switch
					class="protection"
					label={words[protection]}
					checked={switchedOn.has(protection)}
					disabled={busy}
					onCheckedChange={(on) => protect(protection, on)}
				/>
			{/each}
		</div>
		{#if unsupported}
			<p role="alert">{words.unsupported}</p>
		{:else}
			<div><Button icon="i-lucide-venetian-mask" disabled={busy} onclick={run}>{words.run}</Button></div>
		{/if}
		<div class="story" aria-live="polite" data-verdict={verdict}>
			<ol>
				{#each steps as { by, event, count, bytes, refused }, position (position)}
					<li data-by={by} data-refused={refused}>
						<span class="{refused ? 'i-lucide-shield-check' : ACTOR_ICONS[by]} icon" aria-hidden="true"></span>
						<span>
							<strong>{words[by]}:</strong>
							{filledCopy(words[event], { count: count ?? 0 })}
							{#if bytes}<code>{bytes}</code>{/if}
						</span>
					</li>
				{/each}
			</ol>
			{#if verdict}
				<p class="verdict"><span class="{VERDICT_ICONS[verdict]} icon" aria-hidden="true"></span>{words[verdict]}</p>
			{/if}
		</div>
	</div>
</div>

<style>
	.attacks {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(min(100%, 14rem), 1fr));
		gap: var(--spacing-2);
	}

	.named,
	.protection-heading,
	.verdict,
	li {
		display: flex;
		gap: var(--spacing-2);
	}

	.question {
		font-size: var(--text-fluid-sm);
		color: var(--color-muted);
	}

	.bench {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(min(100%, 18rem), 1fr));
		gap: var(--spacing-5);
	}

	.controls {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		align-content: start;
		gap: var(--spacing-3);
	}

	.protections {
		display: grid;
	}

	.story {
		display: grid;
		gap: var(--spacing-3);
	}

	.protection-heading {
		font-weight: 600;
	}

	.protections :global(.protection) {
		min-height: 2.75rem;
	}

	.protections :global(.protection label) {
		padding-block: var(--spacing-2);
	}

	ol {
		display: grid;
		gap: var(--spacing-2);
		margin: 0;
		padding: 0;
		list-style: none;
	}

	.icon {
		flex: none;
		margin-block-start: 0.2em;
	}

	li[data-by='attacker'] .icon {
		color: var(--color-error);
	}

	li[data-refused='true'] .icon {
		color: var(--color-success);
	}

	code {
		display: block;
		font-size: var(--text-fluid-sm);
		color: var(--color-muted);
		overflow-wrap: anywhere;
	}

	.verdict {
		padding: var(--spacing-3);
		border-radius: var(--radius-card);
		font-weight: 600;
	}

	[data-verdict='worked'] .verdict {
		background: var(--color-error-bg);
		color: var(--color-error-fg);
	}

	[data-verdict='limited'] .verdict {
		background: var(--color-warning);
		color: var(--color-on-warning);
	}

	[data-verdict='failed'] .verdict {
		background: var(--color-success-bg);
		color: var(--color-success-fg);
	}
</style>
