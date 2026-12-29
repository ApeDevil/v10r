import type { Locale } from '#lib/i18n/index.ts';
import * as m from '#lib/paraglide/messages.js';
import { VOICE_INPUT_COPY_KEYS, type VoiceInputCopy } from '#lib/showcases/voice-input/showcase-copy.ts';

type Message = (inputs: object, options: { locale: Locale }) => string;

export function voiceInputShowcase(locale: Locale): VoiceInputCopy {
	const messages = m as unknown as Record<string, Message>;
	return Object.fromEntries(
		VOICE_INPUT_COPY_KEYS.map((key) => [key, messages[`showcase_voice_input_${key}`]({}, { locale })]),
	) as VoiceInputCopy;
}
