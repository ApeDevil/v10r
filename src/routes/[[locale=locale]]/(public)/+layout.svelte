<script lang="ts">
import { FeedbackBand } from '#lib/components/composites/feedback-band/index.ts';
import AppShell from '#lib/components/shell/AppShell.svelte';
import { reusePageData } from '#lib/nav/page-data-reuse.ts';
import { governPreloads } from '#lib/nav/preload-policy.ts';
import { accountShellOf } from '#lib/state/account-shell.svelte.ts';
import { getConsent } from '#lib/state/consent.svelte.ts';

let { children, data } = $props();

const consent = getConsent();
const account = $derived(accountShellOf(data));

// A page the CDN served as a file ran no server hook. What two of them do for a rendered page
// happens here instead, in code a rendered page never downloads: the pageview and the locale cookie.
$effect(() => {
	if (!data.staticDelivery) return;
	import('#lib/i18n/remember-locale.ts').then(({ rememberLocale }) => rememberLocale(data.locale));
});

$effect(() => {
	if (!data.staticDelivery || consent.tier !== 'analytics') return;
	import('#lib/analytics/landing-ping.ts').then(({ initLandingPing }) =>
		initLandingPing(() => consent.tier === 'analytics'),
	);
});

$effect(() => governPreloads());
$effect(() => reusePageData());
</script>

<AppShell session={account.session} isAdmin={account.isAdmin} announcements={account.announcements}>
	{@render children()}
	<FeedbackBand />
</AppShell>
