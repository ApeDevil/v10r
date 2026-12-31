<script lang="ts">
import { onMount } from 'svelte';
import Alert from '#lib/components/composites/alert/Alert.svelte';
import Button from '#lib/components/primitives/button/Button.svelte';
import { getToast } from '#lib/state/toast.svelte.ts';
import { startDownload } from '#lib/workspace/start-download.ts';
import type { RecoveryCodesCopy } from './way-in-copy.ts';

interface Props {
	copy: RecoveryCodesCopy;
	codes: readonly string[];
	onsaved: () => void;
}

let { copy, codes, onsaved }: Props = $props();

const toast = getToast();
let region: HTMLElement;

onMount(() => region.focus());

async function copyCodes() {
	try {
		await navigator.clipboard.writeText(codes.join('\n'));
		toast.success(copy.recoveryCopied);
	} catch {
		toast.error(copy.recoveryCopyFailed);
	}
}

function downloadCodes() {
	const text = [`${copy.recoveryHeading} (${window.location.host})`, '', ...codes, ''].join('\n');
	startDownload(new Blob([text], { type: 'text/plain;charset=utf-8' }), 'v10r-recovery-codes.txt');
}
</script>

<section class="codes" bind:this={region} tabindex="-1" aria-label={copy.recoveryHeading}>
	<Alert variant="warning" description={copy.recoveryOnce} />
	<ul>
		{#each codes as code (code)}
			<li><code>{code}</code></li>
		{/each}
	</ul>
	<div class="actions">
		<Button size="sm" variant="outline" icon="i-lucide-copy" onclick={copyCodes}>{copy.recoveryCopy}</Button>
		<Button size="sm" variant="outline" icon="i-lucide-download" onclick={downloadCodes}>
			{copy.recoveryDownload}
		</Button>
		<Button size="sm" variant="ghost" icon="i-lucide-check" onclick={onsaved}>{copy.recoverySaved}</Button>
	</div>
</section>

<style>
	.codes {
		display: flex;
		flex-direction: column;
		gap: var(--spacing-3);
		padding: var(--spacing-4);
		border: 1px dashed var(--color-border);
		border-radius: var(--radius-md);
		background: var(--surface-1);
	}

	ul {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(15rem, 1fr));
		gap: var(--spacing-1) var(--spacing-4);
		margin: 0;
		padding: 0;
		list-style: none;
	}

	code {
		user-select: all;
	}

	.actions {
		display: flex;
		flex-wrap: wrap;
		gap: var(--spacing-2);
	}
</style>
