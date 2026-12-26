<script lang="ts">
/**
 * Offline fallback — precached by the service worker and served for any
 * navigation that fails on the network. Self-contained by design: no AppShell
 * and no load functions. The words are inline because the file is written once,
 * before anyone knows whose address it will answer for.
 */
import { onMount } from 'svelte';
import { Button } from '#lib/components/primitives/index.ts';
import { baseLocale, getLocale, type Locale } from '#lib/i18n/runtime.ts';

const WORDS: Record<
	Locale,
	{ offline: string; needsConnection: string; unreachable: string; noAnswer: string; retry: string }
> = {
	en: {
		offline: "You're offline",
		needsConnection: "This page needs a connection. Your data is safe; try again once you're back online.",
		unreachable: "This page didn't load",
		noAnswer: 'You are connected, but the site did not answer. Try again.',
		retry: 'Try again',
	},
	de: {
		offline: 'Sie sind offline',
		needsConnection:
			'Diese Seite braucht eine Verbindung. Ihre Daten sind sicher; versuchen Sie es wieder, sobald Sie online sind.',
		unreachable: 'Diese Seite wurde nicht geladen',
		noAnswer: 'Sie sind verbunden, aber die Website hat nicht geantwortet. Versuchen Sie es noch einmal.',
		retry: 'Erneut versuchen',
	},
	ru: {
		offline: 'Вы не в сети',
		needsConnection:
			'Этой странице нужно соединение. Ваши данные в безопасности; попробуйте снова, когда появится сеть.',
		unreachable: 'Страница не загрузилась',
		noAnswer: 'Вы в сети, но сайт не ответил. Попробуйте ещё раз.',
		retry: 'Попробовать снова',
	},
};

let locale = $state<Locale>(baseLocale);
let online = $state(false);

const words = $derived(WORDS[locale]);
const title = $derived(online ? words.unreachable : words.offline);

onMount(() => {
	locale = getLocale();
	document.documentElement.lang = locale;
	online = navigator.onLine;
});
</script>

<svelte:window ononline={() => (online = true)} onoffline={() => (online = false)} />

<svelte:head>
	<title>{title} · v10r</title>
	<meta name="robots" content="noindex" />
</svelte:head>

<main class="offline">
	<img src="/icons/icon-192.png" alt="" width="96" height="96" class="offline-logo" />
	<h1 class="offline-title">{title}</h1>
	<p class="offline-line">{online ? words.noAnswer : words.needsConnection}</p>
	<Button size="lg" onclick={() => location.reload()}>{words.retry}</Button>
</main>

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
