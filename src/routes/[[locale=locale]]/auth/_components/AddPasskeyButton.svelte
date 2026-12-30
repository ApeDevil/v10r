<script lang="ts">
import { authClient } from '#lib/auth-client.ts';
import { Alert } from '#lib/components/composites/index.ts';
import { Button, Spinner } from '#lib/components/primitives/index.ts';

interface Props {
	copy: { addPasskey: string; passkeyFailed: string; expired: string };
	onadded: () => void;
	/** Takes over when the sign-in is too old; without it the button says so. */
	onexpired?: () => void;
}

let { copy, onadded, onexpired }: Props = $props();

let adding = $state(false);
let problem = $state<string | null>(null);

function dismissedByPerson(message: string | undefined): boolean {
	return !!message && /not.?allowed|abort/i.test(message);
}

async function addPasskey() {
	if (adding) return;
	adding = true;
	problem = null;
	try {
		const result = await authClient.passkey.addPasskey();
		const error = result?.error as { code?: string; message?: string } | null | undefined;
		if (!error) onadded();
		else if (error.code === 'FRESH_SIGN_IN_REQUIRED' || error.code === 'STEP_UP_REQUIRED') {
			if (onexpired) onexpired();
			else problem = copy.expired;
		} else if (!dismissedByPerson(error.message)) problem = copy.passkeyFailed;
	} catch (error) {
		if (!dismissedByPerson(error instanceof Error ? error.message : undefined)) problem = copy.passkeyFailed;
	} finally {
		adding = false;
	}
}
</script>

{#if problem}
	<Alert variant="error" description={problem} />
{/if}
<Button icon="i-lucide-fingerprint" size="lg" disabled={adding} onclick={addPasskey}>
	{#if adding}<Spinner size="sm" class="mr-2" />{/if}
	{copy.addPasskey}
</Button>
