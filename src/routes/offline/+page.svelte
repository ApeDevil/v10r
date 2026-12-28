<script lang="ts">
/**
 * Offline fallback — precached by the service worker and served for any
 * navigation that fails on the network. Self-contained by design: no AppShell
 * and no load functions. The words are inline because the file is written once,
 * before anyone knows whose address it will answer for. For the Desk's address it
 * opens the Desk on this device, if this browser holds the copy of it.
 */
import { type Component, onMount } from 'svelte';
import { Button } from '#lib/components/primitives/index.ts';
import { baseLocale, getLocale, type Locale } from '#lib/i18n/runtime.ts';
import { opensDesk } from '#lib/pwa/offline-desk-copy.ts';

const WORDS: Record<
	Locale,
	{ offline: string; needsConnection: string; unreachable: string; noAnswer: string; retry: string }
> = {
	en: {
		offline: "You're offline",
		needsConnection: "This page needs a connection. Try again once you're back online.",
		unreachable: "This page didn't load",
		noAnswer: 'You are connected, but the site did not answer. Try again.',
		retry: 'Try again',
	},
	de: {
		offline: 'Sie sind offline',
		needsConnection: 'Diese Seite braucht eine Verbindung. Versuchen Sie es wieder, sobald Sie online sind.',
		unreachable: 'Diese Seite wurde nicht geladen',
		noAnswer: 'Sie sind verbunden, aber die Website hat nicht geantwortet. Versuchen Sie es noch einmal.',
		retry: 'Erneut versuchen',
	},
	ru: {
		offline: 'Вы не в сети',
		needsConnection: 'Этой странице нужно соединение. Попробуйте снова, когда появится сеть.',
		unreachable: 'Страница не загрузилась',
		noAnswer: 'Вы в сети, но сайт не ответил. Попробуйте ещё раз.',
		retry: 'Попробовать снова',
	},
};

let locale = $state<Locale>(baseLocale);
let online = $state(false);
let Desk = $state.raw<Component | null>(null);

const words = $derived(WORDS[locale]);
const title = $derived(online ? words.unreachable : words.offline);

onMount(() => {
	locale = getLocale();
	document.documentElement.lang = locale;
	online = navigator.onLine;
	if (!opensDesk(location.pathname)) return;
	import('./_desk/OfflineDesk.svelte').then(
		(loaded) => {
			Desk = loaded.default;
		},
		() => {},
	);
});
</script>

<svelte:window ononline={() => (online = true)} onoffline={() => (online = false)} />

<svelte:head>
	{#if !Desk}<title>{title} · v10r</title>{/if}
	<meta name="robots" content="noindex" />
</svelte:head>

{#if Desk}
	<Desk />
{:else}
<main class="offline">
	<img src="/icons/icon-192.png" alt="" width="96" height="96" class="offline-logo" />
	<h1 class="offline-title">{title}</h1>
	<p class="offline-line">{online ? words.noAnswer : words.needsConnection}</p>
	<Button size="lg" onclick={() => location.reload()}>{words.retry}</Button>
</main>
{/if}

<style>
	.offline {
		min-height: 100dvh;
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: var(--spacing-4);
		padding: var(--spacing-6);
		padding-bottom: max(var(--spacing-6), env(safe-area-inset-bottom, 0px));
		text-align: center;
		background: var(--color-bg);
		color: var(--color-fg);
	}

	.offline-logo {
		opacity: 0.85;
	}

	.offline-title {
		font-size: var(--text-fluid-2xl);
		font-weight: 700;
	}

	.offline-line {
		max-width: 34rem;
		font-size: var(--text-fluid-sm);
		line-height: 1.5;
	}
</style>
