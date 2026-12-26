/**
 * Where the browser goes once sign-in succeeded. Ordinary destinations are localized pages
 * reached by client navigation; an OAuth authorization request being resumed
 * (`isAuthorizationResumePath`) is a server endpoint that answers with a redirect — to the
 * authorization page or straight back to the external application — so it needs a full
 * navigation, unlocalized.
 *
 * A client navigation keeps the layout data of the anonymous visitor who opened the sign-in page.
 * A rendered destination gets fresh data; one served as a file names nobody, so the sign-in is
 * flagged and the shell asks for the account there. Refreshing the sign-in page itself cannot
 * help: signed in, its load answers with a redirect and the refreshed layout data is dropped.
 */
import { localizeHref } from '#lib/i18n/index.ts';
import { setAuthPendingMarker } from '#lib/state/account-shell.svelte.ts';
import { isAuthorizationResumePath } from '#lib/utils/safe-path.ts';
import { goto } from '$app/navigation';

export function continueAfterSignIn(returnTo: string): void {
	if (isAuthorizationResumePath(returnTo)) {
		window.location.assign(returnTo);
		return;
	}
	setAuthPendingMarker();
	void goto(localizeHref(returnTo), { refreshAll: true });
}
