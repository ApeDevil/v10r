<script lang="ts">
import { Alert, Card, ConfirmDialog } from '#lib/components/composites/index.ts';
import { Button, Spinner } from '#lib/components/primitives/index.ts';
import { fillSignInCopy } from '#lib/device-sign-in/device-sign-in-client.ts';
import { getToast } from '#lib/state/toast.svelte.ts';
import { startDownload } from '#lib/workspace/start-download.ts';
import type { ActionResult, SubmitFunction } from '$app/forms';
import { enhance } from '$app/forms';
import { refreshAll } from '$app/navigation';
import type { WaysInCopy } from '../ways-in-copy.ts';

interface Props {
	copy: WaysInCopy;
	left: number;
	createdOn: string;
	/** Codes a browser without scripts got back with the page. */
	postedCodes: string[] | null;
	action?: string;
	/** Opens what the refusal asks for and submits again afterwards; false when the refusal is final. */
	settleRefusal: (result: ActionResult, form: HTMLFormElement) => boolean;
}

let { copy, left, createdOn, postedCodes, action = '?/createRecoveryCodes', settleRefusal }: Props = $props();

const toast = getToast();

let newCodes = $state<string[] | null>(null);
let dismissed = $state(false);
let creating = $state(false);
let confirming = $state(false);
let replacementAgreed = $state(false);
let form = $state<HTMLFormElement | null>(null);
let codesRegion = $state<HTMLElement | null>(null);

const shownCodes = $derived(dismissed ? null : (newCodes ?? postedCodes));

$effect(() => {
	if (newCodes) codesRegion?.focus();
});

const create: SubmitFunction = ({ formElement, cancel }) => {
	if (left > 0 && !replacementAgreed) {
		cancel();
		confirming = true;
		return;
	}
	creating = true;
	return async ({ result }) => {
		creating = false;
		if (settleRefusal(result, formElement)) return;
		replacementAgreed = false;
		if (result.type !== 'success' || !result.data) {
			toast.error(copy.recoveryFailed);
			return;
		}
		newCodes = result.data.recoveryCodes as string[];
		dismissed = false;
		await refreshAll();
	};
};

function replace() {
	confirming = false;
	replacementAgreed = true;
	form?.requestSubmit();
}

function dismiss() {
	dismissed = true;
	newCodes = null;
}

async function copyCodes(codes: string[]) {
	try {
		await navigator.clipboard.writeText(codes.join('\n'));
		toast.success(copy.recoveryCopied);
	} catch {
		toast.error(copy.recoveryCopyFailed);
	}
}

function downloadCodes(codes: string[]) {
	const text = [`${copy.recoveryHeading} (${window.location.host})`, '', ...codes, ''].join('\n');
	startDownload(new Blob([text], { type: 'text/plain;charset=utf-8' }), 'v10r-recovery-codes.txt');
}
</script>

<Card>
	{#snippet header()}
		<h2 class="text-fluid-lg font-semibold">{copy.recoveryHeading}</h2>
	{/snippet}
	<div class="stack">
		<p class="text-sm text-muted">{copy.recoveryBody}</p>

		{#if shownCodes}
			<section class="codes" bind:this={codesRegion} tabindex="-1" aria-label={copy.recoveryHeading}>
				<Alert variant="warning" description={copy.recoveryOnce} />
				<ul>
					{#each shownCodes as code (code)}
						<li><code>{code}</code></li>
					{/each}
				</ul>
				<div class="actions">
					<Button size="sm" variant="outline" icon="i-lucide-copy" onclick={() => copyCodes(shownCodes)}>
						{copy.recoveryCopy}
					</Button>
					<Button size="sm" variant="outline" icon="i-lucide-download" onclick={() => downloadCodes(shownCodes)}>
						{copy.recoveryDownload}
					</Button>
					<Button size="sm" variant="ghost" icon="i-lucide-check" onclick={dismiss}>{copy.recoverySaved}</Button>
				</div>
			</section>
		{/if}

		<p class="text-sm">
			{left > 0
				? fillSignInCopy(copy.recoveryLeft, { count: String(left), date: createdOn })
				: copy.recoveryNone}
		</p>
		<form method="POST" {action} bind:this={form} use:enhance={create}>
			<Button
				type="submit"
				variant={left > 0 ? 'outline' : 'default'}
				icon={left > 0 ? 'i-lucide-refresh-cw' : 'i-lucide-life-buoy'}
				disabled={creating}
			>
				{#if creating}<Spinner size="xs" class="mr-2" />{/if}
				{left > 0 ? copy.recoveryReplace : copy.recoveryCreate}
			</Button>
		</form>
	</div>
</Card>

<ConfirmDialog
	bind:open={confirming}
	title={copy.recoveryReplaceTitle}
	description={copy.recoveryReplaceBody}
	confirmLabel={copy.recoveryReplace}
	onconfirm={replace}
	oncancel={() => (confirming = false)}
/>

<style>
	.stack,
	.codes {
		display: flex;
		flex-direction: column;
		gap: var(--spacing-3);
	}

	.stack p {
		margin: 0;
	}

	.codes {
		padding: var(--spacing-4);
		border: 1px dashed var(--color-border);
		border-radius: var(--radius-md);
		background: var(--surface-1);
	}

	.codes ul {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(15rem, 1fr));
		gap: var(--spacing-1) var(--spacing-4);
		margin: 0;
		padding: 0;
		list-style: none;
	}

	.codes code {
		user-select: all;
	}

	.actions {
		display: flex;
		flex-wrap: wrap;
		gap: var(--spacing-2);
	}
</style>
