/**
 * Voice Assistance: one dialog per page that says what the browser's speech synthesis can do for a
 * reading, how to install a voice on this kind of system, and which on-device voice reads each
 * language. Wired only when a reading finds no voice or fails, when a Voice setup control is
 * pressed, or from the player's settings, never before. Its markup, styles and every word come
 * drawn in the build for the page's language (`/api/voice-assistance/[locale]`, fetched from the
 * same origin on that first need); its stylesheet shows the parts true to the condition this sets
 * (`data-voice-condition` on the dialog), and this fills in what only the browser knows: its voices.
 *
 * It reads what the browser reports (`getVoices`, `localService`) and nothing else: no inference of
 * installed packages, nothing stored but the reader's voice choices (`voice-choice.ts`), nothing
 * sent. Previews speak through the narration that opened it, so they never overlap a reading.
 */
import { showReadAloudState } from './control-state.ts';
import { listedVoices, localVoiceFor, primaryLanguage } from './local-voice.ts';
import type { NarrationVoices } from './narration.ts';
import { forgetVoiceChoices, storedVoiceChoices, storeVoiceChoice } from './voice-choice.ts';
import { reportVoices } from './voice-condition.ts';

/** The site's content languages: each has a group in Voices even when the text needs none of them. */
const CONTENT_LANGUAGES = ['en', 'de', 'ru'];

const loaded: Record<string, Promise<HTMLDialogElement | null>> = {};
let dialog: HTMLDialogElement;
let control: HTMLElement;
let narration: NarrationVoices | undefined;
let opener: Element | null;
const refresh = () => render(false);

export async function showVoiceAssistance(from: HTMLElement, opened?: NarrationVoices): Promise<void> {
	const lang = document.documentElement.lang;
	loaded[lang] ??= load(lang);
	const shown = await loaded[lang];
	if (!shown || shown.open) return;
	dialog = shown;
	control = from;
	narration = opened;
	opener = document.activeElement;
	open('view', render(false) === 'ready' ? 'voices' : 'setup');
	open('platform', platform());
	narration?.synth.addEventListener('voiceschanged', refresh);
	dialog.showModal();
}

async function load(lang: string): Promise<HTMLDialogElement | null> {
	try {
		const response = await fetch(`/api/voice-assistance/${lang}`);
		if (response.ok) document.body.insertAdjacentHTML('beforeend', (await response.json()).html);
	} catch {
		return null;
	}
	const loadedDialog = document.body.lastElementChild;
	if (!(loadedDialog instanceof HTMLDialogElement)) return null;
	loadedDialog.onclose = () => {
		if (loadedDialog.open) return;
		narration?.synth.removeEventListener('voiceschanged', refresh);
		((opener?.isConnected ? opener : control) as HTMLElement).focus();
	};
	loadedDialog.onkeydown = (event) => event.key === 'Escape' && event.stopPropagation();
	loadedDialog.onclick = async (event) => {
		const button = (event.target as Element).closest('button');
		const data = button?.dataset ?? {};
		if (data.voiceClose !== undefined) loadedDialog.close();
		if (data.voiceChoice !== undefined) {
			storeVoiceChoice(data.voiceLanguage as string, data.voiceChoice);
			for (const option of button?.parentElement?.children ?? []) option.ariaPressed = String(option === button);
		}
		const language = data.voicePreview;
		const voice = language && localVoiceFor(voices(), language, storedVoiceChoices()[language]);
		const sample = dialog.querySelector(`[data-voice-sample="${language}"]`)?.textContent;
		if (voice && sample) narration?.preview(voice, sample);
		if (data.voiceReset !== undefined) forgetVoiceChoices();
		if (data.voiceRecheck !== undefined && narration) {
			narration.error = undefined;
			render(true);
			await listedVoices(narration.synth);
		}
		if (data.voiceReset !== undefined || data.voiceRecheck !== undefined) refresh();
	};
	return loadedDialog;
}

const voices = () => narration?.synth.getVoices() ?? [];

/** Report on the voices as the browser lists them now, show it, and give a served control its reading back. */
function render(pending: boolean): string {
	const lang = document.documentElement.lang;
	const names = new Intl.DisplayNames([lang], { type: 'language' });
	const list = (languages: string[]) =>
		new Intl.ListFormat(lang).format(languages.map((language) => names.of(language) ?? language)) || '—';
	const listed = voices();
	const report = reportVoices({
		supported: Boolean(narration),
		pending,
		voices: listed,
		languages: narration?.languagesOf(control) ?? [],
		error: narration?.error,
	});
	if (report.condition === 'ready' && control.dataset.readAloudState === 'unavailable')
		showReadAloudState(control, 'idle');
	dialog.dataset.voiceCondition = report.condition;
	const facts: Record<string, string> = {
		missing: list(report.missing),
		languages: list(report.languages),
		local: String(report.local),
		remote: String(report.remote),
		error: narration?.error ?? '',
	};
	for (const fact of dialog.querySelectorAll<HTMLElement>('[data-voice-fact]'))
		fact.textContent = facts[fact.dataset.voiceFact as string];

	const choices = storedVoiceChoices();
	const [group, choice] = dialog.querySelectorAll('template');
	dialog.querySelector('[data-voice-groups]')?.replaceChildren(
		...[...new Set([...report.languages, ...CONTENT_LANGUAGES])].map((language) => {
			const shown = group.content.firstElementChild?.cloneNode(true) as HTMLElement;
			const [heading, buttons, none, preview] = shown.children as HTMLCollectionOf<HTMLElement>;
			const local = listed.filter((voice) => voice.localService && primaryLanguage(voice.lang) === language);
			const automatic = localVoiceFor(listed, language);
			const chosen = localVoiceFor(listed, language, choices[language]);
			const kept = chosen?.voiceURI === choices[language];
			const option = (uri: string, words: string, pressed: boolean) => {
				const button = choice.content.firstElementChild?.cloneNode(true) as HTMLElement;
				button.textContent = words;
				button.dataset.voiceLanguage = language;
				button.dataset.voiceChoice = uri;
				button.ariaPressed = String(pressed);
				return button;
			};
			heading.textContent = names.of(language) ?? language;
			buttons.append(
				...(automatic ? [option('', `${choice.dataset.voiceAutomatic} (${automatic.name})`, !kept)] : []),
				...local.map((voice) => option(voice.voiceURI, `${voice.name} · ${voice.lang}`, kept && chosen === voice)),
			);
			none.hidden = local.length > 0;
			preview.hidden = !chosen;
			preview.dataset.voicePreview = language;
			return shown;
		}),
	);
	return report.condition;
}

function open(kind: 'view' | 'platform', name: string): void {
	(dialog.querySelector(`[data-voice-${kind}~="${name}"]`) as HTMLDetailsElement).open = true;
}

/** The kind of system this browser says it runs on, for the Setup steps first shown; the reader can open another. */
function platform(): string {
	const named = /Android|iPhone|iPad|Windows|Mac|Linux/.exec(navigator.userAgent)?.[0] ?? 'other';
	return named === 'Mac' && navigator.maxTouchPoints > 1 ? 'iPad' : named;
}
