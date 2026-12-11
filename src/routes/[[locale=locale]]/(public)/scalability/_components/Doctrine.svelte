<script lang="ts">
/** The doctrine as the page quotes it: the credo and the decision rules, English as written. Drawn in the build. */
import type { ScaleCopy } from '../page-copy.ts';

let {
	doctrine,
	copy,
	locale,
}: { doctrine: { credo: string; rules: { rule: string; because: string }[] }; copy: ScaleCopy; locale: string } =
	$props();
</script>

<blockquote class="credo" lang="en">
	<span class="cell-label" lang={locale}>{copy.credoLabel}</span>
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
