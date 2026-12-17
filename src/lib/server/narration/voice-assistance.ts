/**
 * Voice Assistance and the page-reading bar drawn in the build, one document per locale, served as a
 * file from the same origin and fetched only when a reader first needs either
 * (`#lib/read-aloud/voice-assistance.ts`). The markup carries its own stylesheets, so no page carries
 * the dialog's or the bar's styles, words or markup until then.
 */
import { render } from 'svelte/server';
import PageReading from '#lib/components/composites/read-aloud/PageReading.svelte';
import readAloudStyle from '#lib/components/composites/read-aloud/read-aloud.css?raw';
import VoiceAssistance from '#lib/components/composites/read-aloud/VoiceAssistance.svelte';
import style from '#lib/components/composites/read-aloud/voice-assistance.css?raw';
import type { Locale } from '#lib/i18n/index.ts';
import { provisionedOfferLabels, readingControlLabels, voiceAssistanceLabels } from '#lib/read-aloud/labels.ts';

export function voiceAssistanceHtml(locale: Locale): string {
	const labels = voiceAssistanceLabels(locale);
	const dialog = render(VoiceAssistance, { props: { labels, offer: provisionedOfferLabels(locale) } }).body;
	const bar = render(PageReading, { props: { labels, player: readingControlLabels(locale) } }).body;
	const markup = `${dialog}${bar}`.replace(/<!--[\s\S]*?-->/g, '');
	return markup.replace('>', `><style>${`${readAloudStyle}${style}`.replace(/\s+/g, ' ')}</style>`);
}
