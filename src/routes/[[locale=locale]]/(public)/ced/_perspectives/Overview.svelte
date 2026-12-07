<script lang="ts">
/**
 * Overview: the credo's four steps as a loop, each with the questions it is made of, and the cost
 * model the questions work on. Drawn in the build (`+page.server.ts`); the classes are the page's.
 */
import type { CedView } from './view.ts';

let { view }: { view: CedView } = $props();
const words = $derived(view.copy.perspectives);
const page = $derived(view.copy.page);
const terms = $derived(
	view.discipline.model
		.split('=')[1]
		?.split('×')
		.map((term) => term.trim()) ?? [],
);
</script>

<section id="purpose" aria-labelledby="purpose-heading" class="lead">
	<h2 id="purpose-heading">{view.titles.purpose}</h2>
	<p>{page.purposeAtlas} {page.purposeOneOntology}</p>
	<p class="muted">{page.purposeAlwaysOn} <a href={view.hrefs.principle}>{page.openPrinciple}</a></p>
</section>

<section id="discipline" aria-labelledby="discipline-heading">
	<h2 id="discipline-heading">{view.titles.discipline}</h2>
	<p class="muted">{page.disciplineIntro}</p>
	<div class="plate loop-plate">
		<ol class="loop" aria-label={words.loopAria} lang="en">
			{#each view.discipline.steps as step, index (step.step)}
				<li class="stage" data-stage={index + 1}>
					<p class="stage-name"><span class="numeral" aria-hidden="true">{['I', 'II', 'III', 'IV'][index]}</span>{step.step}</p>
					<ol class="questions">
						{#each step.questions as question (question.position)}
							<li value={question.position}>
								<details>
									<summary><span class="numeral">{question.position}</span> <strong>{question.name}.</strong> {question.question}</summary>
									<p class="muted">{question.answer}</p>
								</details>
							</li>
						{/each}
					</ol>
				</li>
			{/each}
		</ol>
		<p class="return"><span class="i-lucide-refresh-cw" aria-hidden="true"></span>{words.feedback}</p>
	</div>
</section>

<section aria-labelledby="model-heading">
	<h3 id="model-heading">{words.model}</h3>
	<p class="formula" lang="en">
		{#each terms as term, index (term)}
			{#if index > 0}<span class="op" aria-hidden="true">×</span>{/if}
			<span class="term" data-design={index === 1 || index === 2 ? 'true' : undefined}>{term}</span>
		{/each}
	</p>
	<p class="muted">{words.modelNote}</p>
</section>
