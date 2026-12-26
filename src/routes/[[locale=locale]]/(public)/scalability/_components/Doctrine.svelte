<script lang="ts">
let { doctrine, heading }: { doctrine: { rules: { rule: string; because: string }[] }; heading: string } = $props();
</script>

<details class="rules">
	<summary>{heading}</summary>
	<ol lang="en">
		{#each doctrine.rules as rule (rule.rule)}
			<li><strong>{rule.rule}</strong> {rule.because}</li>
		{/each}
	</ol>
</details>
