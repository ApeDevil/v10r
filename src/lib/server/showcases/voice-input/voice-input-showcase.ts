import type { Locale } from '#lib/i18n/index.ts';
import * as m from '#lib/paraglide/messages.js';
import type { BrowserSupport } from '#lib/showcases/voice-input/browser-support.ts';
import type { PathAvailability, TranscriptionPathId } from '#lib/voice-input/transcription-path.ts';

/** Resolved here, so that no page script carries the words in three languages. */
export function voiceInputShowcase(locale: Locale) {
	const words = (message: (inputs: Record<string, never>, options: { locale: Locale }) => string) =>
		message({}, { locale });
	const paths: Array<{ id: TranscriptionPathId; name: string; audio: string; starts: string }> = [
		{
			id: 'on-device',
			name: words(m.showcase_voice_input_device_name),
			audio: words(m.showcase_voice_input_device_audio),
			starts: words(m.showcase_voice_input_device_starts),
		},
		{
			id: 'browser-service',
			name: words(m.showcase_voice_input_service_name),
			audio: words(m.showcase_voice_input_service_audio),
			starts: words(m.showcase_voice_input_service_starts),
		},
		{
			id: 'site-service',
			name: words(m.showcase_voice_input_site_name),
			audio: words(m.showcase_voice_input_site_audio),
			starts: words(m.showcase_voice_input_site_starts),
		},
	];
	const availability: Record<PathAvailability, string> = {
		ready: words(m.showcase_voice_input_state_ready),
		downloadable: words(m.showcase_voice_input_state_downloadable),
		downloading: words(m.showcase_voice_input_state_downloading),
		unavailable: words(m.showcase_voice_input_state_unavailable),
	};
	const next: Record<BrowserSupport['next'], string> = {
		device: words(m.showcase_voice_input_next_device),
		agreed: words(m.showcase_voice_input_next_agreed),
		ask: words(m.showcase_voice_input_next_ask),
		none: words(m.showcase_voice_input_next_none),
	};
	return {
		lede: words(m.showcase_voice_input_lede),
		tryHeading: words(m.showcase_voice_input_try_heading),
		tryBody: words(m.showcase_voice_input_try_body),
		field: words(m.showcase_voice_input_field),
		dictate: words(m.showcase_voice_input_dictate),
		stop: words(m.showcase_voice_input_stop),
		missing: words(m.showcase_voice_input_missing),
		pathsHeading: words(m.showcase_voice_input_paths_heading),
		pathsBody: words(m.showcase_voice_input_paths_body),
		check: words(m.showcase_voice_input_check),
		checking: words(m.showcase_voice_input_checking),
		audioLabel: words(m.showcase_voice_input_audio_label),
		startsLabel: words(m.showcase_voice_input_starts_label),
		paths,
		availability,
		next,
	};
}
