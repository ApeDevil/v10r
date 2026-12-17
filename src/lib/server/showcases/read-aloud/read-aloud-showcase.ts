import type { Locale } from '#lib/i18n/index.ts';
import * as m from '#lib/paraglide/messages.js';
import { provisionedVoiceFigures, readAloudLabels } from '#lib/read-aloud/labels.ts';
import { readingControlsHtml } from '#lib/server/narration/index.ts';
import { READ_ALOUD_COPY_KEYS, type ReadAloudCopy } from '#lib/showcases/read-aloud/showcase-copy.ts';

type Message = (inputs: Record<string, string>, options: { locale: Locale }) => string;

export const VOICE_SAMPLE =
	'Dieser Satz wird auf Ihrem Gerät gesprochen. Kein Text und kein Ton verlässt dabei den Browser. Die Stimme stammt aus Aufnahmen, die Thorsten Müller allen geschenkt hat.';

export function readAloudShowcase(locale: Locale) {
	const inputs = provisionedVoiceFigures(locale);
	const messages = m as unknown as Record<string, Message>;
	const copy = Object.fromEntries(
		READ_ALOUD_COPY_KEYS.map((key) => [key, messages[`showcase_read_aloud_${key}`](inputs, { locale })]),
	) as ReadAloudCopy;
	return {
		copy,
		sample: VOICE_SAMPLE,
		readAloud: readAloudLabels(copy.native_heading, locale),
		readingControls: readingControlsHtml(locale),
	};
}

export type ReadAloudShowcaseProps = ReturnType<typeof readAloudShowcase>;
