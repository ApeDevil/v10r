<script lang="ts">
/**
 * Voice Assistance: the dialog a reader reaches from Voice setup, a failed reading, or the reading
 * controls' settings. Drawn only in the build, once per locale (`/api/voice-assistance/[locale]`),
 * and wired in the browser by `#lib/read-aloud/voice-assistance.ts`, which sets the condition on
 * the dialog (`data-voice-condition`, whose parts its stylesheet shows) and fills in the browser's
 * own facts and voices. It carries every word, so its script carries none. A native modal
 * `<dialog>`: focus containment and an inert page come with it, and Escape once its script keeps
 * the key from the site-wide shortcut; it looks like the shared `Dialog` (an elevated surface over
 * the scrim). Its three views and each system's steps are native disclosures, one open at a time,
 * so choosing among them needs no script.
 */
import { Button } from '#lib/components/primitives/button/index.ts';
import type { VoiceAssistanceLabels } from '#lib/read-aloud/labels.ts';
import { useSurface } from '#lib/styles/elevation.ts';

let { labels }: { labels: VoiceAssistanceLabels } = $props();
const surface = useSurface();

const CONDITIONS = ['unsupported', 'pending', 'empty', 'remote', 'ready'] as const;
/** One short, fixed sentence per content language for a voice preview, whatever the page's language. */
const SAMPLES = {
	en: 'This is how this voice reads aloud.',
	de: 'So klingt diese Stimme beim Vorlesen.',
	ru: 'Так этот голос читает вслух.',
} as const;
const GUIDES = {
	windows:
		'https://support.microsoft.com/en-us/education/download-languages-and-voices-for-immersive-reader-read-mode-and-read-aloud',
	macos: 'https://support.apple.com/guide/mac-help/mchlp2290',
	ios: 'https://support.apple.com/111798',
	android: 'https://support.google.com/accessibility/android/answer/6006983',
	speechDispatcher: 'https://github.com/brailcom/speechd',
	espeak: 'https://github.com/espeak-ng/espeak-ng',
	firefox: 'https://support.mozilla.org/kb/speechd-setup',
	piper: 'https://github.com/OHF-Voice/piper1-gpl',
	piperSamples: 'https://rhasspy.github.io/piper-samples/',
} as const;
</script>

{#snippet guide(href: string, words: string = labels.source)}
	<a {href} rel="noopener noreferrer external" target="_blank">{words}</a>
{/snippet}

<dialog class="voice-assistance" data-voice-assistance {...surface.attrs} aria-labelledby="voice-assistance-title">
	<div class="voice-head">
		<h2 id="voice-assistance-title">{labels.title}</h2>
		<Button variant="ghost" size="icon" type="button" data-voice-close="" aria-label={labels.close}>
			<span class="i-lucide-x" aria-hidden="true"></span>
		</Button>
	</div>
	<p class="voice-quiet">{labels.lead}</p>

	<div class="voice-condition" role="status">
		{#each CONDITIONS as condition}
			<p data-voice-when={condition}>{labels[condition]}</p>
		{/each}
		<p data-voice-when="missing">{labels.missing} <strong data-voice-fact="missing"></strong></p>
		<p data-voice-when="error">{labels.error} <code data-voice-fact="error"></code></p>
	</div>
	<div class="voice-row">
		<Button variant="outline" size="sm" type="button" data-voice-recheck="">
			<span class="i-lucide-refresh-cw" aria-hidden="true"></span>
			{labels.recheck}
		</Button>
		<Button variant="primary" size="sm" type="button" data-voice-close="" data-voice-when="ready">
			{labels.return}
		</Button>
	</div>

	<details name="voice-view" data-voice-view="status">
		<summary>{labels.status}</summary>
		<dl class="voice-facts">
			<dt>{labels.factApi}</dt>
			<dd>
				<span data-voice-when="unsupported">{labels.factNo}</span>
				<span data-voice-unless="unsupported">{labels.factYes}</span>
			</dd>
			<dt>{labels.factLocal}</dt>
			<dd data-voice-fact="local"></dd>
			<dt>{labels.factRemote}</dt>
			<dd data-voice-fact="remote"></dd>
			<dt>{labels.factLanguages}</dt>
			<dd data-voice-fact="languages"></dd>
			<dt>{labels.factMissing}</dt>
			<dd data-voice-fact="missing"></dd>
		</dl>
		<p class="voice-quiet">{labels.factNote}</p>
	</details>

	<details name="voice-view" data-voice-view="setup">
		<summary>{labels.setup}</summary>
		<p class="voice-quiet">{labels.platformNote}</p>
		<details name="voice-platform" data-voice-platform="Linux">
			<summary>Linux</summary>
			<p>{labels.linuxCheck}</p>
			<pre><code>spd-say "Hello"</code></pre>
			<p>{labels.linuxInstall}</p>
			<p>{labels.linuxDebian}</p>
			<pre><code>sudo apt install speech-dispatcher speech-dispatcher-espeak-ng</code></pre>
			<p>{labels.linuxFedora}</p>
			<pre><code>sudo dnf install speech-dispatcher speech-dispatcher-utils</code></pre>
			<p>{labels.linuxOther}</p>
			<p>{labels.linuxFirefox} {@render guide(GUIDES.firefox)}</p>
			<p>{labels.linuxChrome}</p>
			<pre><code>google-chrome --enable-speech-dispatcher
chromium --enable-speech-dispatcher</code></pre>
			<p>{labels.afterwards}</p>
			<p class="voice-quiet">
				{labels.linuxPiper}
				{@render guide(GUIDES.piper, labels.piperProject)} · {@render guide(GUIDES.piperSamples, labels.piperSamples)}
			</p>
			<p class="voice-quiet">
				{@render guide(GUIDES.speechDispatcher, 'Speech Dispatcher')} · {@render guide(GUIDES.espeak, 'eSpeak NG')}
			</p>
		</details>
		<details name="voice-platform" data-voice-platform="Windows">
			<summary>Windows</summary>
			<p>{labels.windowsInstall} {@render guide(GUIDES.windows)}</p>
			<p>{labels.windowsEdge}</p>
			<p>{labels.afterwards}</p>
		</details>
		<details name="voice-platform" data-voice-platform="Mac">
			<summary>macOS</summary>
			<p>{labels.macosInstall} {@render guide(GUIDES.macos)}</p>
			<p>{labels.afterwards}</p>
		</details>
		<details name="voice-platform" data-voice-platform="Android">
			<summary>Android</summary>
			<p>{labels.androidInstall} {@render guide(GUIDES.android)}</p>
			<p>{labels.androidNote}</p>
			<p>{labels.afterwards}</p>
		</details>
		<details name="voice-platform" data-voice-platform="iPhone iPad">
			<summary>iOS, iPadOS</summary>
			<p>{labels.iosInstall} {@render guide(GUIDES.ios)}</p>
			<p>{labels.afterwards}</p>
		</details>
		<details name="voice-platform" data-voice-platform="other">
			<summary>{labels.platformOther}</summary>
			<p>{labels.otherInstall}</p>
			<p>{labels.afterwards}</p>
		</details>
		<p class="voice-quiet">{labels.fallback}</p>
	</details>

	<details name="voice-view" data-voice-view="voices">
		<summary>{labels.voices}</summary>
		<p class="voice-quiet">{labels.voicesIntro}</p>
		<div data-voice-groups></div>
		<Button variant="ghost" size="sm" type="button" data-voice-reset="">{labels.reset}</Button>
		{#each Object.entries(SAMPLES) as [language, sample]}
			<span data-voice-sample={language} lang={language} hidden>{sample}</span>
		{/each}
	</details>

	<template>
		<section class="voice-group">
			<h3>{labels.voices}</h3>
			<div class="voice-row" role="group"></div>
			<p class="voice-quiet">{labels.none}</p>
			<Button variant="outline" size="sm" type="button">
				<span class="i-lucide-play" aria-hidden="true"></span>
				{labels.preview}
			</Button>
		</section>
	</template>
	<template data-voice-automatic={labels.automatic}>
		<Button variant="ghost" size="sm" type="button" aria-pressed="false"><span></span></Button>
	</template>
</dialog>
