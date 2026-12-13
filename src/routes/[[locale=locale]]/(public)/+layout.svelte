<script lang="ts">
import { FeedbackBand } from '#lib/components/composites/feedback-band/index.ts';
import AppShell from '#lib/components/shell/AppShell.svelte';
import { governPreloads } from '#lib/nav/preload-policy.ts';
import { getConsent } from '#lib/state/consent.svelte.ts';

let { children, data } = $props();

const consent = getConsent();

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
</script>

<AppShell session={data.session} isAdmin={data.isAdmin} announcements={data.announcements}>
	{@render children()}
	<FeedbackBand />
</AppShell>
