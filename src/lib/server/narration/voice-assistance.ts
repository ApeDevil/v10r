/**
 * Voice Assistance drawn in the build, one document per locale, served as a file from the same
 * origin and fetched only when a reader first needs it (`#lib/read-aloud/voice-assistance.ts`).
 * The markup carries its own stylesheet, so no page carries the dialog's styles, words or markup
 * until then.
 */
import { render } from 'svelte/server';
import VoiceAssistance from '#lib/components/composites/read-aloud/VoiceAssistance.svelte';
import style from '#lib/components/composites/read-aloud/voice-assistance.css?raw';
import type { Locale } from '#lib/i18n/index.ts';
import { provisionedOfferLabels, voiceAssistanceLabels } from '#lib/read-aloud/labels.ts';

export function voiceAssistanceHtml(locale: Locale): string {
	const labels = voiceAssistanceLabels(locale);
	const { body } = render(VoiceAssistance, { props: { labels, offer: provisionedOfferLabels(locale) } });
	const markup = body.replace(/<!--[\s\S]*?-->/g, '');
	return markup.replace('>', `><style>${style.replace(/\s+/g, ' ')}</style>`);
}
