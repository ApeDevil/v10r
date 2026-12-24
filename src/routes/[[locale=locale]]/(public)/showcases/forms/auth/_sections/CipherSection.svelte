<script lang="ts">
import { Button, GeometricMark, GridPattern, Input, Spinner, TickMarks } from '#lib/components/index.ts';
import * as m from '#lib/paraglide/messages.js';

const simulate = (ms: number) => new Promise((r) => setTimeout(r, ms));

let otp = $state('');
let verifying = $state(false);
let verified = $state(false);
let error = $state<string | null>(null);
let resendCooldown = $state(0);

let isComplete = $derived(otp.length === 6);

function handleInput(event: Event) {
	const input = event.target as HTMLInputElement;
	otp = input.value.replace(/\D/g, '').slice(0, 6);
	input.value = otp;
}

async function handleVerify() {
	if (!isComplete) return;
	verifying = true;
	error = null;

	await simulate(1500);

	if (otp === '123456') {
		verified = true;
	} else {
		error = m.showcase_forms_auth_cipher_invalid();
	}
	verifying = false;
}

function startCooldown() {
	resendCooldown = 30;
	const interval = setInterval(() => {
		resendCooldown--;
		if (resendCooldown <= 0) clearInterval(interval);
	}, 1000);
}

function handleResend() {
	if (resendCooldown > 0) return;
	startCooldown();
}

function reset() {
	otp = '';
	verifying = false;
	verified = false;
	error = null;
	resendCooldown = 0;
}
</script>

<section id="auth-cipher" class="section">
	<h2 class="section-title">
		<GeometricMark shape="hexagon" size={14} class="inline-mark" />
		{m.showcase_forms_auth_section_cipher()}
	</h2>
	<p class="section-description">
		6-digit OTP verification in one input, so code autofill, paste and backspace work as the browser does them.
		Try code <strong>123456</strong> for a successful verification.
	</p>

	<div class="demos">
		<GridPattern cellSize={24} opacity={0.06}>
			<div class="cipher-frame">
				<TickMarks orientation="horizontal" count={13} majorEvery={6} />

				<div class="cipher-inner">
					<div class="cipher-header">
						<span class="i-lucide-shield-check text-3xl text-primary" aria-hidden="true"></span>
						<h3 class="text-xl font-bold text-fg">{m.showcase_forms_auth_cipher_title()}</h3>
						<p class="text-sm text-muted">
							{m.showcase_forms_auth_cipher_subtitle()} <strong class="text-fg">demo@example.com</strong>
						</p>
					</div>

					{#if error}
						<div class="error-alert" role="alert">
							<span class="i-lucide-alert-circle text-lg" aria-hidden="true"></span>
							<span>{error}</span>
						</div>
					{/if}

					{#if verified}
						<div class="success-alert" role="status">
							<span class="i-lucide-check-circle text-lg" aria-hidden="true"></span>
							<div>
								<p class="font-medium">{m.showcase_forms_auth_cipher_verified_title()}</p>
								<p class="text-sm">{m.showcase_forms_auth_cipher_verified_body()}</p>
							</div>
						</div>
					{:else}
						<form class="otp-form" onsubmit={(e) => { e.preventDefault(); handleVerify(); }}>
							<div class="otp-inputs">
								<Input
									inputmode="numeric"
									value={otp}
									class="otp-code"
									autocomplete="one-time-code"
									disabled={verifying}
									error={!!error}
									aria-label={m.auth_verify_code_aria_label()}
									oninput={handleInput}
								/>
							</div>
							<Button
								type="submit"
								variant="default"
								size="lg"
								class="w-full justify-center"
								disabled={!isComplete || verifying}
							>
								{#if verifying}
									<Spinner size="sm" class="mr-2" />
								{/if}
								{m.showcase_forms_auth_cipher_verify()}
							</Button>
						</form>

						<div class="cipher-footer">
							<Button variant="ghost" disabled={resendCooldown > 0} onclick={handleResend}>
								{#if resendCooldown > 0}
									{m.showcase_forms_auth_cipher_resend_cooldown({ seconds: resendCooldown })}
								{:else}
									{m.showcase_forms_auth_cipher_resend()}
								{/if}
							</Button>
						</div>
					{/if}

					{#if verified || error}
						<div class="reset-bar">
							<Button variant="ghost" size="sm" onclick={reset}>
								<span class="i-lucide-rotate-ccw text-sm mr-1" aria-hidden="true"></span>
								{m.showcase_forms_auth_gateway_reset()}
							</Button>
						</div>
					{/if}
				</div>

				<TickMarks orientation="horizontal" count={13} majorEvery={6} />
			</div>
		</GridPattern>
	</div>
</section>

<style>
	.section {
		scroll-margin-top: 5rem;
		margin-bottom: var(--spacing-8);
	}

	.section-title {
		font-size: var(--text-fluid-2xl);
		font-weight: 700;
		margin: 0 0 var(--spacing-2) 0;
		color: var(--color-fg);
		display: flex;
		align-items: center;
		gap: var(--spacing-2);
	}

	.section-description {
		margin: 0 0 var(--spacing-7) 0;
		font-size: var(--text-fluid-base);
		color: var(--color-muted);
		line-height: 1.6;
	}

	.demos {
		display: flex;
		flex-direction: column;
		gap: var(--spacing-6);
	}

	.cipher-frame {
		max-width: 420px;
		margin: 0 auto;
		padding: var(--spacing-6);
		display: flex;
		flex-direction: column;
		gap: var(--spacing-5);
	}

	.cipher-inner {
		display: flex;
		flex-direction: column;
		gap: var(--spacing-5);
		background: var(--surface-2);
		border: 1px solid var(--color-border);
		border-radius: var(--radius-xl);
		padding: var(--spacing-8);
	}

	.cipher-header {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: var(--spacing-2);
		text-align: center;
	}

	.cipher-header h3,
	.cipher-header p {
		margin: 0;
	}

	.error-alert {
		display: flex;
		align-items: center;
		gap: var(--spacing-2);
		padding: var(--spacing-3) var(--spacing-4);
		background: var(--color-error-bg);
		border: 1px solid var(--color-error);
		border-radius: var(--radius-md);
		color: var(--color-error-fg);
		font-size: 0.875rem;
	}

	.success-alert {
		display: flex;
		align-items: flex-start;
		gap: var(--spacing-3);
		padding: var(--spacing-4);
		background: color-mix(in srgb, var(--color-success) 10%, transparent);
		border: 1px solid var(--color-success);
		border-radius: var(--radius-md);
		color: var(--color-fg);
		font-size: 0.875rem;
	}

	.success-alert p {
		margin: 0;
	}

	.otp-form {
		display: flex;
		flex-direction: column;
		gap: var(--spacing-6);
	}

	.otp-inputs {
		display: flex;
		justify-content: center;
	}

	.otp-inputs :global(.otp-code) {
		max-width: 16rem;
		height: 3.5rem;
		padding-left: 0.45em;
		text-align: center;
		font-size: 1.5rem;
		font-weight: 600;
		font-family: monospace;
		letter-spacing: 0.45em;
	}

	.cipher-footer {
		display: flex;
		justify-content: center;
	}


	.reset-bar {
		display: flex;
		justify-content: center;
	}
</style>
