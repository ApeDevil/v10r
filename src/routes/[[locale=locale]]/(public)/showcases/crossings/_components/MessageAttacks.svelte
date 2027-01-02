<script lang="ts">
import type { MessageAttack, MessageProtection } from '#lib/showcases/crossings/message-attacks.ts';
import type { PageData } from '../$types';
import AttackBench from './AttackBench.svelte';
import RealAndSimplified from './RealAndSimplified.svelte';

type Copy = PageData['copy'];
interface Props {
	words: Copy['words'] & Copy['attack'] & Copy['messageAttacks'];
	questions: Copy['map']['questions'];
}

let { words, questions }: Props = $props();

const attacks = $derived<{ attack: MessageAttack; icon: string; question: string; protections: MessageProtection[] }[]>(
	[
		{ attack: 'open-later', icon: 'i-lucide-archive', question: questions.contain, protections: ['fresh-keys'] },
		{ attack: 'send-again', icon: 'i-lucide-refresh-cw', question: questions.protect, protections: ['counted-once'] },
		{
			attack: 'steal-pass',
			icon: 'i-lucide-copy',
			question: questions.identify,
			protections: ['pass-expires', 'pass-bound'],
		},
	],
);

async function* perform(attack: MessageAttack, protections: ReadonlySet<MessageProtection>) {
	const { attackMessage } = await import('#lib/showcases/crossings/message-attacks.ts');
	const { steps, verdict } = await attackMessage(attack, protections, words.messageText);
	yield* steps;
	return verdict;
}
</script>

<h2 id="attack">{words.heading}</h2>
<p>{words.intro}</p>
<AttackBench {attacks} {words} {perform} />
<RealAndSimplified labels={words} real={words.realParts} simplified={words.simplifiedParts} />
