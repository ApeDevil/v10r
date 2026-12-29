import type { Locale } from '#lib/i18n/index.ts';
import { provisionedVoiceFigures, readAloudLabels } from '#lib/read-aloud/labels.ts';
import { readingControlsHtml } from '#lib/server/narration/index.ts';
import { READ_ALOUD_COPY, type ReadAloudCopy } from '#lib/showcases/read-aloud/showcase-copy.ts';

type Message = (inputs: Record<string, string>, options: { locale: Locale }) => string;

export const VOICE_SAMPLE =
	'Dieser Satz wird auf Ihrem Gerät gesprochen. Kein Text und kein Ton verlässt dabei den Browser. Die Stimme stammt aus Aufnahmen, die Thorsten Müller allen geschenkt hat.';

export function readAloudShowcase(locale: Locale) {
	const inputs = provisionedVoiceFigures(locale);
	const copy = Object.fromEntries(
		Object.entries(READ_ALOUD_COPY as unknown as Record<string, Message>).map(([key, message]) => [
			key,
			message(inputs, { locale }),
		]),
	) as ReadAloudCopy;
	return {
		copy,
		sample: VOICE_SAMPLE,
		readAloud: readAloudLabels(copy.native_heading, locale),
		readingControls: readingControlsHtml(locale),
	};
}

export type ReadAloudShowcaseProps = ReturnType<typeof readAloudShowcase>;
