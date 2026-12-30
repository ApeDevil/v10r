<script lang="ts">
/**
 * The visible half of the session lifecycle: the expiry warning and the sign-in-again dialog,
 * drawn from the session state AppShell owns. Losing the account needs no redirect here: a
 * protected page's own guard sends the reader to the login page, a public page stays readable.
 */

import { localizeHref } from '#lib/i18n/index.ts';
import * as m from '#lib/paraglide/messages.js';
import { getModals } from '#lib/state/modals.svelte.ts';
import { getSession } from '#lib/state/session.svelte.ts';
import { getToast } from '#lib/state/toast.svelte.ts';
import { goto } from '$app/navigation';
import { page } from '$app/state';
import { offerReload } from '../offer-reload.ts';
import SessionWarningBanner from './SessionWarningBanner.svelte';

const session = getSession();
const modals = getModals();
const toast = getToast();

let SessionExpiryDialog: typeof import('./SessionExpiryDialog.svelte').default | null = $state(null);
const signedIn = $derived(session.user !== null);
const expired = $derived(session.status === 'expired');

$effect(() => {
	const neededNow = expired;
	if (!signedIn || SessionExpiryDialog) return;
	import('./SessionExpiryDialog.svelte').then(
		(mod) => {
			SessionExpiryDialog = mod.default;
		},
		() => {
			if (neededNow) offerReload(toast, m.nav_log_in());
		},
	);
});

$effect(() => {
	if (session.status !== 'expired') return;
	modals.open('sessionExpiry');
	return () => {
		if (modals.isOpen('sessionExpiry')) modals.close();
	};
});

async function extendSession() {
	// Imported here, not at module scope: every page's shell carries this monitor, and the auth
	// client is only needed once someone asks to stay signed in.
	const { authClient } = await import('#lib/auth-client.ts');
	// The cookie cache answers with the old expiry and never reaches the renewal.
	const { data, error } = await authClient.getSession({ query: { disableCookieCache: true } });
	if (error) throw error;
	if (!data) return session.markExpired();
	// The page's own copy says "No email address" where the auth client answers with a placeholder.
	const user = session.user?.id === data.user.id ? session.user : data.user;
	session.updateSession({ expiresAt: data.session.expiresAt, user });
}

function signIn() {
	goto(`${localizeHref('/auth/login')}?returnTo=${encodeURIComponent(page.url.pathname + page.url.search)}`);
}
</script>

{#if session.status === 'warning' && !session.warningDismissed}
	<SessionWarningBanner
		timeRemaining={session.timeRemaining}
		onExtend={extendSession}
		onDismiss={() => session.dismissWarning()}
	/>
{/if}

{#if SessionExpiryDialog && session.user}
	<SessionExpiryDialog email={session.user.email} onSignIn={signIn} />
{/if}
