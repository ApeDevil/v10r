<script lang="ts">
/**
 * New-version handling (PWA update UX). Two tiers, never interruptive:
 *
 * Tier 1 — silent update-on-navigation: when a new build is live and the user
 * navigates anyway, the client-side nav is converted into a full-page load
 * (which picks up the new assets) and the waiting service worker is told to
 * activate. The reload rides a navigation the user already asked for.
 *
 * Tier 2 — long sessions that never navigate (parked in the chatbot / a long
 * doc) get ONE persistent toast with a Reload action after 30 minutes.
 *
 * Neither reloads over unsaved input: `app-update.ts` decides, per tab.
 */

import { onDestroy } from 'svelte';
import * as m from '#lib/paraglide/messages.js';
import { getToast } from '#lib/state/toast.svelte.ts';
import { browser } from '$app/env';
import { beforeNavigate } from '$app/navigation';
import { updated } from '$app/state';
import { createAppUpdate } from './app-update.ts';
import { watchReloadReadiness } from './reload-readiness.ts';

const IDLE_PROMPT_MS = 30 * 60 * 1000;

const toast = getToast();

let registration: ServiceWorkerRegistration | undefined;
let offered: string | undefined;
let superseded = false;

function offer() {
	if (offered) toast.remove(offered);
	offered = toast.show({
		type: 'info',
		message: m.shell_update_available(),
		duration: 0,
		action: { label: m.shell_update_reload(), onclick: () => update?.accept() },
	});
}

const readiness = browser ? watchReloadReadiness(window) : undefined;
const update =
	readiness &&
	createAppUpdate({
		readiness,
		waitingWorker: () => registration?.waiting,
		load: (destination) => (destination ? location.assign(destination) : location.reload()),
		offer,
		confirmLoss: () => window.confirm(m.shell_update_unsaved_confirm()),
	});
onDestroy(() => readiness?.stop());

$effect(() => {
	if (!('serviceWorker' in navigator)) return;
	navigator.serviceWorker.getRegistration().then((reg) => {
		registration = reg;
	});
	const takenOver = () => {
		superseded = true;
		update?.workerTookOver();
	};
	navigator.serviceWorker.addEventListener('controllerchange', takenOver);
	return () => navigator.serviceWorker.removeEventListener('controllerchange', takenOver);
});

// Tier 1 — ride the user's own navigation.
beforeNavigate((nav) => {
	if (!updated.current && !superseded) return;
	// Full-page loads and external leaves already fetch fresh assets; a shallow navigation
	// loads nothing, so it is no moment to swap the build.
	if (nav.shallow) return;
	if (!nav.to?.url || nav.willUnload || nav.type === 'leave') return;
	if (update?.rideNavigation(nav.to.url.href)) nav.cancel();
});

// Tier 2 — one polite prompt for navigation-less sessions.
$effect(() => {
	if (!updated.current || offered) return;
	const timer = setTimeout(() => {
		if (!offered) offer();
	}, IDLE_PROMPT_MS);
	return () => clearTimeout(timer);
});
</script>
