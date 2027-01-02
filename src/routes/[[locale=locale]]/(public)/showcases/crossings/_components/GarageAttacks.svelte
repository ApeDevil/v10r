<script lang="ts">
import Button from '#lib/components/primitives/button/Button.svelte';
import type { CommandName, GarageProtection, SimulatedGarage } from '#lib/device-link/index.ts';
import type { GarageAttack } from '#lib/showcases/crossings/garage-attacks.ts';
import type { PageData } from '../$types';
import AttackBench from './AttackBench.svelte';
import RealAndSimplified from './RealAndSimplified.svelte';

type Copy = PageData['copy'];
interface Props {
	words: Copy['words'] & Copy['attack'] & Copy['garage'];
	questions: Copy['map']['questions'];
}

let { words, questions }: Props = $props();

const attacks = $derived<{ attack: GarageAttack; icon: string; question: string; protections: GarageProtection[] }[]>([
	{ attack: 'open-later', icon: 'i-lucide-archive', question: questions.contain, protections: ['FreshExchange'] },
	{ attack: 'send-again', icon: 'i-lucide-repeat', question: questions.protect, protections: ['ReplayMemory'] },
	{ attack: 'pose-as-remote', icon: 'i-lucide-copy', question: questions.identify, protections: ['Authentication'] },
]);

let garage: SimulatedGarage | null = null;
let remote = 0;
let phase = $state<'off' | 'loading' | 'ready' | 'unavailable'>('off');
let doorOpen = $state(false);
let attacking = $state(false);

async function replaceGarage(without: readonly GarageProtection[]) {
	const [{ openSimulatedGarage }, { prepareGarage }] = await Promise.all([
		import('#lib/device-link/index.ts'),
		import('#lib/showcases/crossings/garage-attacks.ts'),
	]);
	const next = await openSimulatedGarage(without);
	garage?.close();
	garage = next;
	remote = prepareGarage(next);
	lookAtDoor();
	return next;
}

function lookAtDoor() {
	doorOpen = garage?.snapshot().door === 'Open';
}

async function start() {
	phase = 'loading';
	try {
		await replaceGarage([]);
		phase = 'ready';
	} catch {
		phase = 'unavailable';
	}
}

async function press(command: CommandName) {
	const { useRemote } = await import('#lib/showcases/crossings/garage-attacks.ts');
	if (!garage) return;
	useRemote(garage, remote, command);
	lookAtDoor();
}

async function* perform(attack: GarageAttack, protections: ReadonlySet<GarageProtection>) {
	const protectionsOfAttack = attacks.find((entry) => entry.attack === attack)?.protections ?? [];
	const attacked = await replaceGarage(protectionsOfAttack.filter((protection) => !protections.has(protection)));
	const { attackGarage } = await import('#lib/showcases/crossings/garage-attacks.ts');
	const steps = attackGarage(attacked, remote, attack);
	let step = steps.next();
	while (!step.done) {
		if (attacked !== garage) return 'failed' as const;
		lookAtDoor();
		yield step.value;
		step = steps.next();
	}
	return step.value;
}

$effect(() => () => {
	garage?.close();
	garage = null;
});
</script>

{#snippet scene()}
	<div class="scene">
		<svg viewBox="0 0 240 170" role="img" aria-labelledby="garage-door" data-door={doorOpen ? 'open' : 'closed'}>
			<title id="garage-door">{doorOpen ? words.doorOpen : words.doorClosed}</title>
			<defs><clipPath id="garage-opening"><rect x="50" y="68" width="140" height="92" /></clipPath></defs>
			<path class="roof" d="M20 62 120 12l100 50z" />
			<path class="wall" d="M32 62h176v98H32z" />
			<path class="inside" d="M50 68h140v92H50z" />
			<g class="car">
				<path d="M74 134h92v16H74zM86 134l10-20h48l10 20" />
				<circle cx="92" cy="150" r="8" />
				<circle cx="148" cy="150" r="8" />
			</g>
			<g clip-path="url(#garage-opening)">
				<g class="door"><path d="M50 68h140v92H50z" /><path class="slats" d="M50 91h140M50 114h140M50 137h140" /></g>
			</g>
		</svg>
		<p class="position">
			<span class="{doorOpen ? 'i-lucide-door-open' : 'i-lucide-lock'} icon" aria-hidden="true"></span>
			<span role="status">{doorOpen ? words.doorOpen : words.doorClosed}</span>
		</p>
		<div class="remote" role="group" aria-label={words.remote}>
			<span>{words.remote}</span>
			<Button size="sm" variant="outline" icon="i-lucide-chevron-up" disabled={attacking} onclick={() => press('Open')}>
				{words.openDoor}
			</Button>
			<Button size="sm" variant="outline" icon="i-lucide-chevron-down" disabled={attacking} onclick={() => press('Close')}>
				{words.closeDoor}
			</Button>
		</div>
	</div>
{/snippet}

<h2 id="garage">{words.heading}</h2>
<p>{words.intro}</p>

{#if phase === 'ready'}
	<AttackBench {attacks} {words} {perform} {scene} bind:busy={attacking} />
{:else}
	<div>
		<Button icon="i-lucide-play" disabled={phase === 'loading'} onclick={start}>
			{phase === 'loading' ? words.loading : words.start}
		</Button>
	</div>
	{#if phase === 'unavailable'}<p role="alert">{words.unavailable}</p>{/if}
{/if}

<RealAndSimplified labels={words} real={words.realParts} simplified={words.simplifiedParts} />

<style>
	.scene {
		display: grid;
		justify-items: center;
		align-content: start;
		gap: var(--spacing-3);
	}

	svg {
		width: 100%;
		max-width: 24rem;
	}

	.roof {
		fill: var(--color-primary-dim);
	}

	.wall {
		fill: var(--surface-2);
		stroke: var(--e2-border);
	}

	.inside {
		fill: var(--color-warning-light);
	}

	.car path {
		fill: var(--color-accent);
	}

	.car circle {
		fill: var(--color-fg);
	}

	.door {
		fill: var(--color-secondary);
		transition: translate var(--duration-slower) var(--ease-default);
	}

	.slats {
		stroke: var(--color-muted);
		stroke-width: 2;
	}

	[data-door='open'] .door {
		translate: 0 -84px;
	}

	.position,
	.remote {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: center;
		gap: var(--spacing-2);
	}

	.position {
		font-weight: 600;
	}

	.remote {
		padding: var(--spacing-2) var(--spacing-3);
		border: 2px solid var(--color-border);
		border-radius: var(--radius-card);
		background: var(--surface-1);
	}

	@media (prefers-reduced-motion: reduce) {
		.door {
			transition: none;
		}
	}
</style>
