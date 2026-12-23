<script lang="ts">
/** The doctrine as the page quotes it: the credo in the reader's language and the decision rules, English as written. Drawn in the build. */
import type { ScaleCopy } from '../page-copy.ts';

let { doctrine, copy }: { doctrine: { credo: string; rules: { rule: string; because: string }[] }; copy: ScaleCopy } =
	$props();
</script>

<blockquote class="credo">
	<span class="cell-label">{copy.credoLabel}</span>
	{doctrine.credo}
</blockquote>

<details class="rules">
	<summary>{copy.rulesHeading}</summary>
	<ol lang="en">
		{#each doctrine.rules as rule (rule.rule)}
			<li><strong>{rule.rule}</strong> {rule.because}</li>
		{/each}
	</ol>
	<p class="muted">{copy.englishNote}</p>
</details>
