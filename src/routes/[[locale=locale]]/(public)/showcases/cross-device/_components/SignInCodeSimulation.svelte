<script lang="ts">
import { Alert, Card } from '#lib/components/composites/index.ts';
import { Stack } from '#lib/components/layout/index.ts';
import { Button, Input, ModeChip } from '#lib/components/primitives/index.ts';
import { SIGN_IN_CODE_LENGTH } from '#lib/device-sign-in/device-sign-in-wire.ts';
import { fillCopy } from '#lib/showcases/cross-device/cross-device-client.ts';
import type { CrossDeviceCopy } from '#lib/showcases/cross-device/cross-device-view.ts';
import {
	approveSignInCode,
	drawSignInCode,
	enterSignInCode,
	formatSignInCode,
	idleSignInCode,
	letSignInTimePass,
	normalizeSignInCode,
	refuseSignInCode,
	requestSignInCode,
	SIGN_IN_CODE_LIFETIME_MS,
	type SignInCodeOrigin,
	signInMinutesLeft,
} from '#lib/showcases/cross-device/sign-in-code-simulation.ts';

let { copy }: { copy: CrossDeviceCopy } = $props();

let simulation = $state(idleSignInCode());
let entry = $state('');

const lifetimeMinutes = SIGN_IN_CODE_LIFETIME_MS / 60_000;
const shownCode = $derived(formatSignInCode(simulation.code));
const fromStranger = $derived(simulation.origin === 'someone-else');
const open = $derived(simulation.stage === 'shown' || simulation.stage === 'matched');

function randomIndex(size: number): number {
	return crypto.getRandomValues(new Uint32Array(1))[0] % size;
}

function ask(origin: SignInCodeOrigin) {
	simulation = requestSignInCode(simulation, origin, drawSignInCode(randomIndex));
	entry = '';
}

function enter(event: SubmitEvent) {
	event.preventDefault();
	simulation = enterSignInCode(simulation, entry);
	entry = '';
}

function startOver() {
	simulation = idleSignInCode();
	entry = '';
}
</script>

<Card>
	{#snippet header()}
		<div class="card-head">
			<h2 class="text-fluid-lg font-semibold">{copy.codeHeading}</h2>
			<ModeChip mode="sandbox" />
		</div>
	{/snippet}
	<Stack gap="4">
		<p>{copy.codeBody}</p>

		{#if simulation.stage === 'idle'}
			<p class="text-sm text-muted">{copy.codeIdle}</p>
		{/if}
		<div class="row">
			<Button size="sm" variant={open ? 'outline' : 'default'} onclick={() => ask('own-device')}>{copy.codeOwnStart}</Button>
			<Button size="sm" variant="outline" onclick={() => ask('someone-else')}>{copy.codeStrangerStart}</Button>
		</div>

		{#if simulation.stage !== 'idle'}
			<div class="screens">
				<section class="screen" aria-label={copy.codeLaptopHeading}>
					<h3 class="font-semibold">{copy.codeLaptopHeading}</h3>
					{#if fromStranger}
						<p class="text-sm">{fillCopy(copy.codeStrangerMessage, { code: shownCode })}</p>
					{/if}
					{#if open}
						<p class="code" aria-live="polite">{shownCode}</p>
						<p class="text-sm">{fillCopy(copy.codeShown, { minutes: signInMinutesLeft(simulation) })}</p>
						<p role="status" class="text-sm text-muted">{copy.codeWaiting}</p>
					{:else}
						<p role="status">{simulation.stage === 'approved' ? copy.codeLaptopSignedIn : copy.codeLaptopSignedOut}</p>
					{/if}
				</section>

				<section class="screen" aria-label={copy.codeMakiHeading}>
					<h3 class="font-semibold">{copy.codeMakiHeading}</h3>
					{#if simulation.stage === 'shown'}
						{#if simulation.wrongEntry}
							<Alert variant="error" description={fillCopy(copy.codeWrong, { left: simulation.attemptsLeft })} />
						{/if}
						<form class="row code-form" onsubmit={enter}>
							<label class="code-field">
								<span class="text-sm">{copy.codeEntryLabel}</span>
								<Input
									bind:value={entry}
									class="code-input"
									autocomplete="off"
									autocapitalize="characters"
									spellcheck="false"
									maxlength={SIGN_IN_CODE_LENGTH + 2}
									required
								/>
							</label>
							<Button type="submit" size="sm" disabled={normalizeSignInCode(entry).length !== SIGN_IN_CODE_LENGTH}>
								{copy.codeEnter}
							</Button>
						</form>
						<p class="text-sm text-muted">{copy.codeWarning}</p>
					{:else if simulation.stage === 'matched'}
						<p>{copy.codeRequest}</p>
						<p><strong>{fromStranger ? copy.codeDeviceStranger : copy.codeDeviceOwn}</strong></p>
						<Alert variant="warning" description={copy.codeWarning} />
						<p class="text-sm text-muted">{copy.codeAdmin}</p>
						<div class="row">
							<Button size="sm" onclick={() => (simulation = approveSignInCode(simulation))}>{copy.codeApprove}</Button>
							<Button size="sm" variant="outline" onclick={() => (simulation = refuseSignInCode(simulation))}>
								{copy.codeRefuse}
							</Button>
						</div>
					{:else if simulation.stage === 'approved'}
						<Alert
							variant={fromStranger ? 'error' : 'success'}
							description={fromStranger ? copy.codeApprovedStranger : copy.codeApprovedOwn}
						/>
					{:else if simulation.stage === 'refused'}
						<Alert
							variant={fromStranger ? 'success' : 'info'}
							description={fromStranger ? copy.codeRefusedStranger : copy.codeRefusedOwn}
						/>
					{:else if simulation.stage === 'expired'}
						<p role="status">{copy.codeExpired}</p>
					{:else if simulation.stage === 'locked'}
						<Alert variant="warning" description={copy.codeLocked} />
					{/if}
				</section>
			</div>

			<div class="row">
				{#if open}
					<Button
						size="sm"
						variant="ghost"
						onclick={() => (simulation = letSignInTimePass(simulation, SIGN_IN_CODE_LIFETIME_MS))}
					>
						{fillCopy(copy.codeTimePass, { minutes: lifetimeMinutes })}
					</Button>
				{/if}
				<Button size="sm" variant="ghost" onclick={startOver}>{copy.codeReset}</Button>
			</div>
		{/if}
	</Stack>
</Card>

<style>
	.card-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--spacing-3);
	}
	.row {
		display: flex;
		flex-wrap: wrap;
		gap: var(--spacing-2);
	}
	.screens {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(16rem, 1fr));
		gap: var(--spacing-3);
	}
	.screen {
		display: flex;
		flex-direction: column;
		gap: var(--spacing-2);
		padding: var(--spacing-3);
		border: 1px solid var(--color-border);
		border-radius: var(--radius-md);
	}
	.screen p {
		margin: 0;
	}
	.code {
		font-size: 2.25rem;
		font-weight: 700;
		letter-spacing: 0.08em;
	}
	.code-form {
		align-items: flex-end;
	}
	.code-field {
		display: flex;
		flex-direction: column;
		gap: var(--spacing-1);
	}
	.code-field :global(.code-input) {
		width: 12ch;
		letter-spacing: 0.1em;
		text-transform: uppercase;
	}
</style>
