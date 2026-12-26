<script lang="ts">
import { Button } from '#lib/components/primitives/index.ts';

interface Props {
	text: string;
	copyLabel: string;
	copiedLabel: string;
	code?: boolean;
}

let { text, copyLabel, copiedLabel, code = false }: Props = $props();

let copied = $state(false);
let timer: ReturnType<typeof setTimeout> | undefined;

async function copy() {
	await navigator.clipboard.writeText(text);
	copied = true;
	clearTimeout(timer);
	timer = setTimeout(() => (copied = false), 2000);
}
</script>

<div class="copy-block">
	{#if code}<pre lang="en"><code>{text}</code></pre>{:else}<p>{text}</p>{/if}
	<Button variant="outline" onclick={copy} icon={copied ? 'i-lucide-check' : 'i-lucide-copy'}>
		<span aria-live="polite">{copied ? copiedLabel : copyLabel}</span>
	</Button>
</div>

<style>
	.copy-block {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: var(--spacing-3);
		padding: var(--spacing-4);
		border: 1px solid var(--color-border);
		border-radius: var(--radius-md);
		background: var(--color-subtle);
	}

	pre,
	p {
		flex: 1 1 18rem;
		min-width: 0;
		margin: 0;
		line-height: 1.5;
		color: var(--color-fg);
	}

	pre {
		font-family: var(--font-mono, ui-monospace, monospace);
		font-size: var(--text-fluid-sm);
		white-space: pre-wrap;
		overflow-wrap: anywhere;
	}
</style>
