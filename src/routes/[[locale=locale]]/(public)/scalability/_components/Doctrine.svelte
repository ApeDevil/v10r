<script lang="ts">
import type { ScaleCopy } from '../page-copy.ts';

let { doctrine, copy }: { doctrine: { rules: { rule: string; because: string }[] }; copy: ScaleCopy } = $props();
</script>

<details class="rules">
	<summary>{copy.rulesHeading}</summary>
	<ol lang="en">
		{#each doctrine.rules as rule (rule.rule)}
			<li><strong>{rule.rule}</strong> {rule.because}</li>
		{/each}
	</ol>
	<p class="muted">{copy.englishNote}</p>
</details>
