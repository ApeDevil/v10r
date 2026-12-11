<script lang="ts">
import type { PrinciplesCopy } from '../overview-copy.ts';

let { copy }: { copy: PrinciplesCopy } = $props();
</script>

<h2 id="principles-title">{copy.title}</h2>
<p class="section-lead">{copy.lead}</p>
<ol class="principles">
	{#each copy.rules as rule}
		<li>{rule}</li>
	{/each}
</ol>
