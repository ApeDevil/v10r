/**
 * The downloaded voice, one per site: the reviewed browser-local neural voice of the Read Aloud
 * showcase (`#lib/showcases/read-aloud/`), shared by every page so that one download, one kept copy
 * and one runtime serve the showcase, Voice Assistance and the narration alike. Loaded only when a
 * reader opens Voice Assistance or reads with this voice; nothing here contacts anyone by itself.
 * Provisioning stays behind the reader's agreement (`provision`) and the release stage
 * (`provisioningOpen`); speaking a kept voice reads it from this browser's storage, verified again.
 */
import { provisioningOpen } from '#lib/showcases/read-aloud/provisioning-release.ts';
import { openWorkerSynthesis } from '#lib/showcases/read-aloud/synthesis.ts';
import { MAX_TEXT_CHARS, sentences } from '#lib/showcases/read-aloud/voice-config.ts';
import {
	createVoiceDemo,
	type DemoState,
	type SpeechEnd,
	supportsProvisionedVoice,
} from '#lib/showcases/read-aloud/voice-demo.ts';
import { THORSTEN_CC0 } from '#lib/showcases/read-aloud/voice-manifest.ts';
import { hasStoredVoice } from '#lib/showcases/read-aloud/voice-store.ts';

export const PROVISIONED_VOICE = THORSTEN_CC0;

const listeners = new Set<(state: DemoState) => void>();

export const provisionedVoice = createVoiceDemo(
	PROVISIONED_VOICE,
	(state) => {
		for (const listener of listeners) listener(state);
	},
	provisionedVoiceOpen,
	openWorkerSynthesis,
);

export function followProvisionedVoice(listener: (state: DemoState) => void): () => void {
	listeners.add(listener);
	return () => listeners.delete(listener);
}

export function provisionedVoiceOpen(): boolean {
	return provisioningOpen(PROVISIONING_STAGE, document.cookie);
}

export { supportsProvisionedVoice };

export function provisionedVoiceKept(): Promise<boolean> {
	if (!supportsProvisionedVoice()) return Promise.resolve(false);
	return hasStoredVoice(caches, [PROVISIONED_VOICE.model.url, PROVISIONED_VOICE.config.url]).catch(() => false);
}

export async function provisionedVoiceReady(): Promise<boolean> {
	const phase = provisionedVoice.state.phase;
	if (phase === 'ready' || phase === 'speaking') return true;
	if (phase === 'checking' || phase === 'downloading' || phase === 'loading') return false;
	if (!(await provisionedVoiceKept())) return false;
	await provisionedVoice.open();
	return provisionedVoice.state.phase === 'ready';
}

export async function speakProvisioned(text: string, rate: number): Promise<SpeechEnd> {
	for (const passage of passages(text)) {
		const end = await provisionedVoice.speak(passage, rate);
		if (end !== 'ended') return end;
	}
	return 'ended';
}

export function stopProvisioned(): void {
	provisionedVoice.stop();
}

function passages(text: string): string[] {
	const out: string[] = [];
	let passage = '';
	for (const sentence of sentences(text, PROVISIONED_VOICE.language)) {
		for (let start = 0; start < sentence.length; start += MAX_TEXT_CHARS) {
			const piece = sentence.slice(start, start + MAX_TEXT_CHARS);
			if (passage && passage.length + piece.length + 1 > MAX_TEXT_CHARS) {
				out.push(passage);
				passage = '';
			}
			passage = passage ? `${passage} ${piece}` : piece;
		}
	}
	if (passage) out.push(passage);
	return out;
}
