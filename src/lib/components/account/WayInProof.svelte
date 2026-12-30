<script lang="ts">
import { StepUpDialog } from '#lib/components/composites/index.ts';
import type { SignInProviderId } from '#lib/sign-in-providers.ts';
import type { ActionResult } from '$app/forms';
import FreshSignInDialog from './FreshSignInDialog.svelte';
import type { ProofCopy } from './way-in-copy.ts';

interface Props {
	copy: ProofCopy;
	hasPasskey: boolean;
	providers: readonly SignInProviderId[];
	/** The page that a sign-in elsewhere comes back to. */
	askedFrom: string;
	/** A browser without scripts already got the refusal with the page. */
	refused?: boolean;
}

let { copy, hasPasskey, providers, askedFrom, refused = false }: Props = $props();

let stepUpOpen = $state(false);
// svelte-ignore state_referenced_locally
let freshSignInOpen = $state(refused);
let retry: (() => void) | null = null;

/** Asks for the second factor, then does `then`. */
export function stepUp(then: () => void) {
	retry = then;
	stepUpOpen = true;
}

/** Opens the proof that a refusal asks for and does `again` afterwards; false when the refusal is final. */
export function settleCode(code: string | undefined, again: () => void): boolean {
	if (code === 'STEP_UP_REQUIRED') stepUp(again);
	else if (code === 'FRESH_SIGN_IN_REQUIRED') {
		retry = again;
		freshSignInOpen = true;
	} else return false;
	return true;
}

export function askForProof(result: ActionResult, form: HTMLFormElement): boolean {
	if (result.type !== 'failure') return false;
	const { stepUpRequired, freshSignInRequired } = (result.data ?? {}) as Record<string, unknown>;
	const code = stepUpRequired ? 'STEP_UP_REQUIRED' : freshSignInRequired ? 'FRESH_SIGN_IN_REQUIRED' : undefined;
	return settleCode(code, () => form.requestSubmit());
}

function proven() {
	const again = retry;
	retry = null;
	again?.();
}
</script>

<StepUpDialog bind:open={stepUpOpen} onverified={proven} oncancel={() => (retry = null)} />

<FreshSignInDialog bind:open={freshSignInOpen} {copy} {hasPasskey} {providers} {askedFrom} onproven={proven} />
