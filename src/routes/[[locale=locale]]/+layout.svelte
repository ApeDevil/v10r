<script lang="ts">
// Global CSS, UnoCSS utilities, and fonts are imported in the ROOT layout
// (src/routes/+layout.svelte) so they survive `+page@.svelte` breakouts that
// shed this chrome layer (the full-screen 3D viewer/customizer).
import { Tooltip as TooltipPrimitive } from 'bits-ui';
import { untrack } from 'svelte';
import { initConfirmPing } from '#lib/analytics/confirm-ping.ts';
import { initJourneyBeacon } from '#lib/analytics/journey-beacon.ts';
import {
	initTelemetry,
	setTelemetryConsent,
	setTelemetrySession,
	telemetryOnNavigate,
} from '#lib/analytics/telemetry.ts';
import { setVercelAnalyticsConsent, trackVercelPageview } from '#lib/analytics/vercel.ts';
import { BRAND_NAME } from '#lib/branding.ts';
import PairingStrip from '#lib/components/shell/PairingStrip.svelte';
import UpdatePrompt from '#lib/components/shell/UpdatePrompt.svelte';
import VelyMinimizedBubble from '#lib/components/shell/VelyMinimizedBubble.svelte';
import { localizeHref } from '#lib/i18n/index.ts';
import { baseLocale, locales } from '#lib/paraglide/runtime.js';
import { authPending, clearAuthPendingMarker, initSessionRefresh } from '#lib/pwa/session-refresh.ts';
import { initKeyboardHandler, registerShortcut } from '#lib/shortcuts/index.ts';
import {
	accountShellOf,
	askAccountShell,
	knownSignedIn,
	rememberAccountShell,
	setAccountShellContext,
} from '#lib/state/account-shell.svelte.ts';
import { chatbotConversation } from '#lib/state/chatbot-conversation.svelte.ts';
import { setConsentContext } from '#lib/state/consent.svelte.ts';
import { deviceShell } from '#lib/state/device-shell.ts';
import { setModalsContext } from '#lib/state/modals.svelte.ts';
import { setSidebarContext } from '#lib/state/sidebar.svelte.ts';
import { setStyleContext } from '#lib/state/style.svelte.ts';
import { setThemeContext } from '#lib/state/theme.svelte.ts';
import { setToastContext } from '#lib/state/toast.svelte.ts';
import { browser } from '$app/env';
import { afterNavigate, goto } from '$app/navigation';
import { page } from '$app/state';

let { children, data } = $props();

// A page served as a file was written before any visitor existed, so its data carries no
// preferences: the browser reads the same cookies the layout load reads for a rendered page.
// svelte-ignore state_referenced_locally
const device = browser && data.staticDelivery ? deviceShell(document.cookie) : null;

// svelte-ignore state_referenced_locally
const theme = setThemeContext({ mode: device?.themeMode ?? data.themeMode });
// svelte-ignore state_referenced_locally
const sidebar = setSidebarContext(device?.sidebarWidth ?? data.sidebarWidth);
const modals = setModalsContext();
const toast = setToastContext();
// svelte-ignore state_referenced_locally
const styleState = setStyleContext(device?.style ?? data.style);
const consent = setConsentContext();

// A rendered page names the account in its data; a page served as a file names none, so the
// browser keeps what it learned and asks the server for it once (#lib/state/account-shell.svelte.ts).
const account = $derived(accountShellOf(data));
setAccountShellContext(() => account);
$effect(() => {
	if (!data.staticDelivery) {
		rememberAccountShell(account);
		return;
	}
	const locale = data.locale;
	untrack(() => {
		const pending = authPending();
		void askAccountShell(locale, pending).then(() => {
			if (pending && knownSignedIn()) clearAuthPendingMarker();
		});
	});
});

// Sync style state when server data changes (e.g. after navigation). The data of a page served
// as a file never changes and names no visitor's style, so there the state keeps its own.
$effect(() => {
	if (!data.staticDelivery) styleState.update(data.style);
});

$effect(() => {
	initJourneyBeacon();
	// The templated route is the cardinality-bounded grouping key; page.route.id
	// is SvelteKit's matched route, which the server templates the same way.
	initTelemetry(() => page.route.id ?? '(unknown)');
	// Consent-free by construction (constant payload, nothing read from the
	// device — see confirm-ping.ts). Deliberately NOT inside the consent effect
	// below: consent.tier is still null at mount, and this must not wait on it.
	// An error page is no pageview, and below consent the ping is what records one.
	initConfirmPing(page.status < 400 ? data.analyticsConfirmToken : null);
});

// Analytics collection follows consent reactively — a mid-session withdrawal
// stops collection and drops anything already queued, without a reload.
// One boolean drives BOTH the first-party lane and Vercel Web Analytics, so the
// two can never disagree about what the visitor agreed to. Vercel's script is
// injected on first grant and never before it.
$effect(() => {
	const analyticsConsent = consent.tier === 'analytics';
	setTelemetryConsent(analyticsConsent);
	setVercelAnalyticsConsent(analyticsConsent);
});

// The identified lane (/account, /showcases/desk) is governed by the session, not the
// banner — same predicate as the server's collect-policy.
$effect(() => {
	setTelemetrySession(account.session !== null);
});

// Close out the previous page's engagement window on SPA navigation, and report the new
// page to Vercel's lane (both stand aside for a shallow one: the page did not change).
afterNavigate(({ shallow, type }) => {
	if (shallow) return;
	telemetryOnNavigate();
	// The landing page is reported when the Vercel script is injected, not here.
	if (type !== 'enter') trackVercelPageview();
});

// Wake-time session revalidation (idempotent): bfcache restores + logins that
// complete outside this window (installed-PWA OAuth / magic-link).
$effect(() => {
	initSessionRefresh();
});

$effect(() => {
	const cleanup = initKeyboardHandler();

	const unregisterSearch = registerShortcut({
		id: 'quicksearch',
		keys: 'mod+k',
		description: 'Search anything',
		category: 'global',
		action: () => modals.toggle('quickSearch'),
	});

	const unregisterAI = registerShortcut({
		id: 'ai-assistant',
		keys: 'mod+j',
		description: 'AI help',
		category: 'global',
		action: () => chatbotConversation.toggle(),
	});

	const unregisterHelp = registerShortcut({
		id: 'shortcuts-help',
		keys: 'shift+/',
		description: 'Show keyboard shortcuts',
		category: 'global',
		action: () => modals.open('shortcuts'),
	});

	const unregisterEscape = registerShortcut({
		id: 'close-modal',
		keys: 'escape',
		description: 'Close current modal',
		category: 'global',
		action: () => modals.close(),
	});

	const unregisterHome = registerShortcut({
		id: 'nav-home',
		keys: 'g h',
		description: 'Navigate home',
		category: 'navigation',
		action: () => goto(localizeHref('/')),
	});

	const unregisterSettings = registerShortcut({
		id: 'nav-settings',
		keys: 'g s',
		description: 'Navigate settings',
		category: 'navigation',
		action: () => goto(localizeHref('/account/settings')),
	});

	const unregisterDocs = registerShortcut({
		id: 'nav-docs',
		keys: 'g d',
		description: 'Navigate docs',
		category: 'navigation',
		action: () => goto(localizeHref('/docs')),
	});

	const unregisterShuffle = registerShortcut({
		id: 'shuffle-style',
		keys: 'mod+shift+r',
		description: 'Shuffle Style',
		category: 'global',
		action: () => styleState.roll(toast),
	});

	return () => {
		cleanup();
		unregisterSearch();
		unregisterAI();
		unregisterHelp();
		unregisterEscape();
		unregisterHome();
		unregisterSettings();
		unregisterDocs();
		unregisterShuffle();
	};
});
</script>

<svelte:head>
	<title>{page.data.title ? `${page.data.title} - ${BRAND_NAME}` : BRAND_NAME}</title>
	{#each locales as lang}
		<link rel="alternate" hreflang={lang} href={localizeHref(page.url.pathname, { locale: lang })} />
	{/each}
	<link rel="alternate" hreflang="x-default" href={localizeHref(page.url.pathname, { locale: baseLocale })} />
	<link rel="canonical" href={page.url.origin + page.url.pathname} />
</svelte:head>

<TooltipPrimitive.Provider>
	{#key page.data.locale}
		{@render children()}
	{/key}
</TooltipPrimitive.Provider>

{#if data.debugOwnerActive}
	<PairingStrip />
{/if}

<!-- Mobile restore affordance for a minimized Vely (sidebar trigger is offscreen on
	phones). Outside the locale {#key} so a minimized thread survives a locale switch. -->
<VelyMinimizedBubble />

<UpdatePrompt />

<div class="sr-only" aria-live="polite" aria-atomic="true">
	{styleState.announcement}
</div>
