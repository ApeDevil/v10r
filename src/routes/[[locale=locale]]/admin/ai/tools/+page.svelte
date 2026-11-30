<script lang="ts">
import ToolTopology from '#lib/components/admin/ai/ToolTopology.svelte';
import { Card } from '#lib/components/composites/index.ts';
import { Stack } from '#lib/components/layout/index.ts';

let { data } = $props();
</script>
<Stack gap="6">
	<Card>
		{#snippet header()}
			<h2 class="text-fluid-lg font-semibold">Chatbot Tool Topology</h2>
		{/snippet}
		<ToolTopology tools={data.tools} />
	</Card>
</Stack>
