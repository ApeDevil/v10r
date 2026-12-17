import type { Locale } from '#lib/i18n/index.ts';
import * as m from '#lib/paraglide/messages.js';
import { readAloudLabels } from '#lib/read-aloud/labels.ts';
import { readingControlsHtml } from '#lib/server/narration/index.ts';
import { READ_ALOUD_COPY_KEYS, type ReadAloudCopy } from '#lib/showcases/read-aloud/showcase-copy.ts';
import { RUNTIME_SHOWN_SIZE, THORSTEN_CC0 } from '#lib/showcases/read-aloud/voice-manifest.ts';

type Message = (inputs: Record<string, string>, options: { locale: Locale }) => string;

export const VOICE_SAMPLE =
	'Dieser Satz wird auf Ihrem Gerät gesprochen. Kein Text und kein Ton verlässt dabei den Browser. Die Stimme stammt aus Aufnahmen, die Thorsten Müller allen geschenkt hat.';

const PLACEHOLDERS = ['role', 'received', 'total', 'host'] as const;

function fill(locale: Locale): Record<string, string> {
	const voice = THORSTEN_CC0;
	return {
		...Object.fromEntries(PLACEHOLDERS.map((name) => [name, `{${name}}`])),
		name: voice.name,
		rate: new Intl.NumberFormat(locale).format(voice.sampleRate),
		revision: voice.revision.slice(0, 7),
		model: voice.model.shownSize,
		config: voice.config.shownSize,
		runtime: RUNTIME_SHOWN_SIZE,
		size: voice.model.shownSize,
	};
}

export function readAloudShowcase(locale: Locale) {
	const inputs = fill(locale);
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
