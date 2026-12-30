<script lang="ts">
import { onMount } from 'svelte';
import { MediaQuery } from 'svelte/reactivity';
import { authClient } from '#lib/auth-client.ts';
import { Altcha } from '#lib/components/composites/index.ts';
import { Badge, Button, Input, Spinner } from '#lib/components/primitives/index.ts';
import { continueAfterSignIn } from '#lib/continue-after-sign-in.ts';
import { authErrorMessage, errorMessage } from '#lib/errors/index.ts';
import { localizeHref } from '#lib/i18n/index.ts';
import * as m from '#lib/paraglide/messages.js';
import { SIGN_IN_PROVIDERS, type SignInProviderId } from '#lib/sign-in-providers.ts';
import { clearAuthPendingMarker, setAuthPendingMarker } from '#lib/state/account-shell.svelte.ts';
import { browser } from '$app/env';
import { goto } from '$app/navigation';
import DeviceSignInRequest from './_components/DeviceSignInRequest.svelte';

let { data } = $props();

// Installed-PWA detection: display-mode covers Android/desktop installs,
// navigator.standalone covers iOS home-screen apps. SSR falls back to browser
// mode (the reorder is a progressive enhancement after hydration).
const displayModeStandalone = new MediaQuery('(display-mode: standalone)', false);
const standalone = $derived(
	displayModeStandalone.current || (browser && (navigator as Navigator & { standalone?: boolean }).standalone === true),
);

let email = $state('');
let emailOpen = $state(false);
let sendingCode = $state(false);
let loadingProvider = $state<string | null>(null);
// Seeded when the auth rate limiter bounced a full-page navigation (e.g. an
// OAuth callback) here via ?error=rate_limited.
// svelte-ignore state_referenced_locally
let error = $state<string | null>(data.rateLimited ? m.auth_login_error_rate_limited() : null);

// ALTCHA single-use payload. Re-mount after consumption via captchaKey.
let altchaToken = $state<string | null>(null);
let captchaKey = $state(0);

// Pending-OTP resume: if iOS suspends/kills the installed app while the user
// checks mail, relaunch lands here (start_url) with the verify flow orphaned.
// The marker (written on OTP send, cleared on verify) offers a way back.
interface PendingOtp {
	email: string;
	returnTo: string;
	sentAt: number;
}
const OTP_MARKER_KEY = 'v10r:pending-otp';
const OTP_MARKER_TTL_MS = 10 * 60 * 1000;

let pendingOtp = $state<PendingOtp | null>(null);

// Remembered choice: the method this browser last signed in with gets a
// "Last used" badge — never a reorder, the install-mode arrangement above
// decides which group is primary. Written when a method is STARTED
// successfully (code sent, OAuth redirect issued, passkey resolved); a
// method, not an identity, so a shared device leaks nothing worth guarding.
type LoginMethod = 'otp' | 'passkey' | SignInProviderId;
const LOGIN_METHODS: readonly LoginMethod[] = ['otp', 'passkey', ...SIGN_IN_PROVIDERS.map(({ id }) => id)];
const LAST_METHOD_KEY = 'v10r:last-login-method';

let lastMethod = $state<LoginMethod | null>(null);

function rememberMethod(method: LoginMethod) {
	try {
		localStorage.setItem(LAST_METHOD_KEY, method);
	} catch {}
}

function forgetMethod() {
	try {
		localStorage.removeItem(LAST_METHOD_KEY);
	} catch {}
}

function resumeOtp() {
	if (!pendingOtp) return;
	const params = new URLSearchParams({ email: pendingOtp.email, returnTo: pendingOtp.returnTo });
	goto(`/auth/verify?${params.toString()}`);
}

function dismissPendingOtp() {
	pendingOtp = null;
	try {
		localStorage.removeItem(OTP_MARKER_KEY);
	} catch {}
}

let isBusy = $derived(sendingCode || !!loadingProvider);
let canSubmit = $derived(!isBusy && !!email.trim() && !!altchaToken);

function consumeCaptcha(): string | null {
	const t = altchaToken;
	altchaToken = null;
	captchaKey += 1;
	return t;
}

let passkeyAutofillOffered = false;

/**
 * Conditional UI: surface passkeys in the email field's autofill dropdown, which needs that field
 * on the page. A pending conditional request is auto-preempted by simplewebauthn's internal abort
 * service when the explicit passkey button (or any modal ceremony) runs.
 */
async function offerPasskeyAutofill() {
	if (passkeyAutofillOffered || !data.passkeysEnabled || !window.PublicKeyCredential) return;
	passkeyAutofillOffered = true;
	try {
		if (!(await PublicKeyCredential.isConditionalMediationAvailable?.())) return;
		const result = await authClient.signIn.passkey({ autoFill: true });
		if (result && !result.error) {
			rememberMethod('passkey');
			continueAfterSignIn(data.returnTo);
		}
	} catch {
		// Aborted/preempted conditional request — expected, ignore.
	}
}

function toggleEmail() {
	emailOpen = !emailOpen;
	if (emailOpen) void offerPasskeyAutofill();
}

function focusOnOpen(field: HTMLElement) {
	field.focus();
}

async function handleOtp(event: SubmitEvent) {
	event.preventDefault();
	const token = consumeCaptcha();
	if (!email.trim() || !token) return;
	sendingCode = true;
	error = null;

	try {
		const result = await authClient.emailOtp.sendVerificationOtp({
			email: email.trim(),
			type: 'sign-in',
			fetchOptions: { headers: { 'x-altcha-token': token } },
		});
		if (result.error) {
			error = authErrorMessage(result.error, m.auth_login_error_otp_failed);
			sendingCode = false;
		} else {
			try {
				localStorage.setItem(
					OTP_MARKER_KEY,
					JSON.stringify({ email: email.trim(), returnTo: data.returnTo, sentAt: Date.now() } satisfies PendingOtp),
				);
			} catch {}
			rememberMethod('otp');
			const params = new URLSearchParams({
				email: email.trim(),
				returnTo: data.returnTo,
			});
			goto(`/auth/verify?${params.toString()}`);
		}
	} catch {
		error = m.auth_login_error_otp_failed();
		sendingCode = false;
	}
}

/** Asks a new account without an email address for a second way in; every other one passes straight through. */
const KEEP_ACCESS_PATH = '/auth/keep-access';

async function handleOAuth(provider: SignInProviderId) {
	loadingProvider = provider;
	error = null;

	// In an installed PWA the OAuth round trip completes in the system browser —
	// the marker lets the wake-time revalidation refresh this window's session.
	setAuthPendingMarker();
	// The redirect leaves this page before anything after `await` runs, so the
	// choice is remembered up front and forgotten again on a reported error.
	rememberMethod(provider);
	try {
		const result = await authClient.signIn.social({
			provider,
			callbackURL: data.returnTo,
			newUserCallbackURL: `${localizeHref(KEEP_ACCESS_PATH)}?${new URLSearchParams({ returnTo: data.returnTo })}`,
		});
		if (result?.error) {
			// signIn.social reports rate limiting (429) via result.error, not throw.
			clearAuthPendingMarker();
			forgetMethod();
			error = authErrorMessage(result.error, () => errorMessage('INTERNAL'));
			loadingProvider = null;
		}
	} catch (err) {
		clearAuthPendingMarker();
		forgetMethod();
		error = err instanceof Error ? err.message : errorMessage('INTERNAL');
		loadingProvider = null;
	}
}

/** WebAuthn user-cancel surfaces as a NotAllowedError — a dismissal, not a failure. */
function isCeremonyCancel(message: string | undefined): boolean {
	return !!message && /not.?allowed|abort/i.test(message);
}

async function handlePasskey() {
	loadingProvider = 'passkey';
	error = null;

	try {
		const result = await authClient.signIn.passkey();
		if (result?.error) {
			if (!isCeremonyCancel(result.error.message)) {
				// authErrorMessage turns a 429 into the sign-in copy instead of the
				// limiter's raw "Too many requests" text.
				error = authErrorMessage(result.error, m.auth_login_passkey_failed);
			}
		} else {
			rememberMethod('passkey');
			continueAfterSignIn(data.returnTo);
			return;
		}
	} catch (err) {
		if (!isCeremonyCancel(err instanceof Error ? err.message : undefined)) {
			error = m.auth_login_passkey_failed();
		}
	}
	loadingProvider = null;
}

onMount(() => {
	try {
		const remembered = localStorage.getItem(LAST_METHOD_KEY);
		if (remembered && (LOGIN_METHODS as readonly string[]).includes(remembered)) {
			lastMethod = remembered as LoginMethod;
		}
	} catch {}

	// Restore an interrupted OTP flow (fresh marker only).
	try {
		const raw = localStorage.getItem(OTP_MARKER_KEY);
		if (raw) {
			const parsed = JSON.parse(raw) as PendingOtp;
			if (parsed.email && Date.now() - parsed.sentAt < OTP_MARKER_TTL_MS) {
				pendingOtp = parsed;
			} else {
				localStorage.removeItem(OTP_MARKER_KEY);
			}
		}
	} catch {}
});
</script>
{#snippet lastUsed(method: LoginMethod)}
	{#if lastMethod === method}
		<Badge variant="secondary" class="ml-2">{m.auth_login_last_used()}</Badge>
	{/if}
{/snippet}

{#snippet passkeyButton()}
	{#if data.passkeysEnabled}
		<Button
			variant="outline"
			size="lg"
			class="w-full justify-center"
			disabled={isBusy}
			onclick={handlePasskey}
		>
			{#if loadingProvider === 'passkey'}
				<Spinner size="sm" class="mr-3" />
			{:else}
				<span class="i-lucide-fingerprint text-xl mr-3" aria-hidden="true"></span>
			{/if}
			{m.auth_login_passkey()}
			{@render lastUsed('passkey')}
		</Button>
	{/if}
{/snippet}

{#snippet oauthButtons()}
	{#each SIGN_IN_PROVIDERS.filter(({ id }) => data.offeredSignInProviders.includes(id)) as provider (provider.id)}
		<Button
			variant="outline"
			size="lg"
			class="w-full justify-center"
			disabled={isBusy}
			onclick={() => handleOAuth(provider.id)}
		>
			{#if loadingProvider === provider.id}
				<Spinner size="sm" class="mr-3" />
			{:else if provider.id === 'google'}
				<svg class="mr-3" width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
					<path d="M12.48 10.92v3.28h7.84c-.24 1.84-.853 3.187-1.787 4.133-1.147 1.147-2.933 2.4-6.053 2.4-4.827 0-8.6-3.893-8.6-8.72s3.773-8.72 8.6-8.72c2.6 0 4.507 1.027 5.907 2.347l2.307-2.307C18.747 1.44 16.133 0 12.48 0 5.867 0 .307 5.387.307 12s5.56 12 12.173 12c3.573 0 6.267-1.173 8.373-3.36 2.16-2.16 2.84-5.213 2.84-7.667 0-.76-.053-1.467-.173-2.053H12.48z"/>
				</svg>
			{:else}
				<span class="{provider.icon} text-xl mr-3" aria-hidden="true"></span>
			{/if}
			{provider.name}
			{@render lastUsed(provider.id)}
		</Button>
	{/each}
{/snippet}

<div class="login-page">
	<div class="login-card">
		<div class="login-header">
			<h1 class="text-2xl font-bold text-fg">{m.auth_login_title()}</h1>
		</div>

		{#if data.authorizing}
			<div class="success-alert" role="status">
				<span class="i-lucide-plug text-lg" aria-hidden="true"></span>
				<p class="text-sm">{m.auth_login_authorizing_notice()}</p>
			</div>
		{/if}

		{#if error}
			<div class="error-alert" role="alert">
				<span class="i-lucide-alert-circle text-lg" aria-hidden="true"></span>
				<span>{error}</span>
			</div>
		{/if}

		{#if pendingOtp}
			<div class="resume-card" role="status">
				<span class="i-lucide-mail-open text-lg" aria-hidden="true"></span>
				<div class="resume-text">
					<p class="font-medium">{m.auth_login_pending_code_title()}</p>
					<p class="text-sm">{pendingOtp.email}</p>
				</div>
				<div class="resume-actions">
					<Button size="sm" icon="i-lucide-arrow-right" onclick={resumeOtp}>{m.auth_login_pending_code_continue()}</Button>
					<Button size="sm" variant="ghost" icon="i-lucide-x" onclick={dismissPendingOtp}>{m.auth_login_pending_code_dismiss()}</Button>
				</div>
			</div>
		{/if}

		<div class="login-actions">
			{#if standalone}
				{@render passkeyButton()}
				{@render oauthButtons()}
				<p class="standalone-caveat">{m.auth_login_standalone_oauth_caveat()}</p>
			{:else}
				{@render oauthButtons()}
				{@render passkeyButton()}
			{/if}
		</div>

		<div class="divider">
			<span>{m.auth_login_or()}</span>
		</div>
		<DeviceSignInRequest
			copy={data.deviceSignIn.copy}
			approvalPage={data.deviceSignIn.approvalPage}
			returnTo={data.returnTo}
		/>

		<div class="email-section">
			<Button
				variant="ghost"
				size="sm"
				class="w-full justify-center"
				aria-expanded={emailOpen}
				aria-controls="email-sign-in"
				disabled={isBusy}
				icon="i-lucide-mail"
				onclick={toggleEmail}
			>
				{m.auth_login_use_email()}
				{@render lastUsed('otp')}
			</Button>

			<form id="email-sign-in" class="email-form" hidden={!emailOpen} onsubmit={handleOtp}>
				{#if emailOpen}
					<Input
						{@attach focusOnOpen}
						type="email"
						placeholder={m.auth_login_email_placeholder()}
						bind:value={email}
						disabled={isBusy}
						autocomplete="username webauthn"
						aria-label={m.auth_login_email_aria_label()}
					/>

					<div class="captcha-row">
						{#key captchaKey}
							<Altcha onverified={(payload) => (altchaToken = payload)} onexpired={() => (altchaToken = null)} />
						{/key}
					</div>

					<Button type="submit" size="md" class="w-full justify-center" disabled={!canSubmit}>
						{#if sendingCode}
							<Spinner size="sm" class="mr-2" />
						{:else}
							<span class="i-lucide-hash text-base mr-2" aria-hidden="true"></span>
						{/if}
						{m.auth_login_send_code()}
					</Button>
				{/if}
			</form>
		</div>

		<p class="text-xs text-center mt-6">
			<a href={localizeHref('/showcases/privacy/data')} class="text-fg underline transition-colors duration-fast hover:text-primary focus-visible:rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary">{m.auth_login_privacy_link()}</a>
		</p>

		<div class="login-footer">
			<Button href={localizeHref('/auth/recovery')} variant="ghost" size="sm" icon="i-lucide-life-buoy">
				{m.auth_login_lost_access()}
			</Button>
			<Button href={localizeHref('/')} variant="ghost" size="sm">
				<span class="i-lucide-arrow-left text-base mr-2" aria-hidden="true"></span>
				{m.auth_login_back_home()}
			</Button>
		</div>
	</div>
</div>

<style>
	.login-page {
		display: flex;
		align-items: center;
		justify-content: center;
		min-height: 100vh;
		padding: var(--spacing-4);
	}

	.login-card {
		width: 100%;
		max-width: 400px;
		background: var(--surface-2);
		border: 1px solid var(--color-border);
		border-radius: var(--radius-xl);
		padding: var(--spacing-8);
		box-shadow: var(--shadow-lg);
	}

	.login-header {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: var(--spacing-2);
		margin-bottom: var(--spacing-8);
		text-align: center;
	}

	.login-header h1 {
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
		margin-bottom: var(--spacing-6);
	}

	.success-alert {
		display: flex;
		align-items: flex-start;
		gap: var(--spacing-3);
		padding: var(--spacing-4);
		background: color-mix(in srgb, var(--color-primary) 10%, transparent);
		border: 1px solid var(--color-primary);
		border-radius: var(--radius-md);
		color: var(--color-fg);
		font-size: 0.875rem;
	}

	.success-alert p {
		margin: 0;
	}

	.email-section {
		display: flex;
		flex-direction: column;
		gap: var(--spacing-3);
		margin-top: var(--spacing-6);
	}

	.email-form:not([hidden]) {
		display: flex;
		flex-direction: column;
		gap: var(--spacing-3);
	}

	.captcha-row {
		display: flex;
		justify-content: center;
		margin: var(--spacing-3) 0 var(--spacing-2) 0;
	}

	.divider {
		display: flex;
		align-items: center;
		gap: var(--spacing-3);
		margin: var(--spacing-6) 0;
		color: var(--color-muted);
		font-size: 0.8125rem;
	}

	.divider::before,
	.divider::after {
		content: '';
		flex: 1;
		height: 1px;
		background: var(--color-border);
	}

	.login-actions {
		display: flex;
		flex-direction: column;
		gap: var(--spacing-3);
	}

	.standalone-caveat {
		margin: var(--spacing-2) 0 0;
		text-align: center;
		font-size: 0.75rem;
		color: var(--color-muted);
	}

	.resume-card {
		display: flex;
		align-items: center;
		gap: var(--spacing-3);
		padding: var(--spacing-3) var(--spacing-4);
		background: color-mix(in srgb, var(--color-primary) 10%, transparent);
		border: 1px solid var(--color-primary);
		border-radius: var(--radius-md);
		font-size: 0.875rem;
		margin-bottom: var(--spacing-6);
	}

	.resume-card p {
		margin: 0;
	}

	.resume-text {
		flex: 1;
		min-width: 0;
	}

	.resume-text .text-sm {
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.resume-actions {
		display: flex;
		flex-direction: column;
		gap: var(--spacing-1);
	}

	.login-footer {
		display: flex;
		flex-wrap: wrap;
		gap: var(--spacing-2);
		justify-content: center;
		margin-top: var(--spacing-6);
	}
</style>
