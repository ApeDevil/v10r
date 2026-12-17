/**
 * Voice Assistance: one dialog per page that says what the browser's speech synthesis can do for a
 * reading, how to install a voice on this kind of system, which voice reads each language, and what
 * to check when nothing is heard. Wired only when a reading finds no voice or fails, when a Voice
 * setup control is pressed, or from Change voice and I hear nothing, never before. Its markup,
 * styles and every word come drawn in the build for the page's language
 * (`/api/voice-assistance/[locale]`, fetched from the same origin on that first need); its
 * stylesheet shows the parts true to the condition this sets (`data-voice-condition` on the dialog),
 * and this fills in what only the browser knows: its voices, and whether it keeps the downloaded one.
 *
 * It reads what the browser reports (`getVoices`, `localService`) and nothing else, stores nothing
 * but the reader's voice choices (`voice-choice.ts`), and sends nothing: the downloaded voice
 * (`provisioned-voice.ts`) is fetched only after the reader agrees to its offer. Samples speak
 * through the narration that opened it, so they never overlap a reading.
 */
import { showReadAloudState } from './control-state.ts';
import { listedVoices, localVoiceFor, primaryLanguage } from './local-voice.ts';
import type { NarrationVoices } from './narration.ts';
import { forgetVoiceChoices, PROVISIONED_CHOICES, storedVoiceChoices, storeVoiceChoice } from './voice-choice.ts';
import { reportVoices } from './voice-condition.ts';

/** The site's content languages: each has a group in Voices even when the text needs none of them. */
const CONTENT_LANGUAGES = ['en', 'de', 'ru'];

export type VoiceView = 'setup' | 'voices' | 'trouble';

interface Markup {
	dialog: HTMLDialogElement;
	reading: HTMLElement | null;
}

const loaded: Record<string, Promise<Markup | null>> = {};
let dialog: HTMLDialogElement;
let control: HTMLElement;
let narration: NarrationVoices | undefined;
let opener: Element | null;
let provisioned: typeof import('./provisioned-voice.ts') | undefined;
let unfollow: (() => void) | undefined;
let kept = false;
const refresh = () => render(false);

/** The dialog and the page-reading bar of the page's language, placed in the page once. */
export function assistanceMarkup(): Promise<Markup | null> {
	const lang = document.documentElement.lang;
	loaded[lang] ??= load(lang);
	return loaded[lang];
}

export async function showVoiceAssistance(
	from: HTMLElement,
	opened?: NarrationVoices,
	view?: VoiceView,
): Promise<void> {
	const shown = (await assistanceMarkup())?.dialog;
	if (!shown || shown.open) return;
	dialog = shown;
	control = from;
	narration = opened;
	opener = document.activeElement;
	open('view', view ?? (render(false) === 'ready' ? 'voices' : 'setup'));
	render(false);
	open('platform', platform());
	narration?.synth.addEventListener('voiceschanged', refresh);
	dialog.showModal();
	void followProvisioned();
}

async function load(lang: string): Promise<Markup | null> {
	try {
		const response = await fetch(`/api/voice-assistance/${lang}`);
		if (response.ok) document.body.insertAdjacentHTML('beforeend', (await response.json()).html);
	} catch {
		return null;
	}
	const loadedDialog = document.body.querySelector<HTMLDialogElement>('dialog[data-voice-assistance]:last-of-type');
	if (!loadedDialog) return null;
	loadedDialog.onclose = () => {
		if (loadedDialog.open) return;
		narration?.synth.removeEventListener('voiceschanged', refresh);
		unfollow?.();
		unfollow = undefined;
		((opener?.isConnected ? opener : control) as HTMLElement).focus();
	};
	loadedDialog.onkeydown = (event) => event.key === 'Escape' && event.stopPropagation();
	loadedDialog.onclick = (event) => void act((event.target as Element).closest('button'));
	return { dialog: loadedDialog, reading: document.body.querySelector<HTMLElement>('[data-page-reading-bar]') };
}

async function act(button: HTMLButtonElement | null): Promise<void> {
	const data = button?.dataset ?? {};
	if (data.voiceClose !== undefined) dialog.close();
	if (data.voiceChoice !== undefined) {
		storeVoiceChoice(data.voiceLanguage as string, data.voiceChoice);
		refresh();
	}
	const language = data.voicePlay === '' ? primaryLanguage(document.documentElement.lang) : data.voicePlay;
	const sample = language && dialog.querySelector(`[data-voice-sample="${language}"]`)?.textContent;
	if (language && sample) {
		const chosen = data.voiceUri;
		const voice =
			chosen === PROVISIONED_CHOICES[language]
				? 'provisioned'
				: localVoiceFor(voices(), language, chosen || storedVoiceChoices()[language]);
		if (voice) narration?.preview(voice, sample);
	}
	if (data.voiceHush !== undefined) narration?.hush();
	if (data.voiceReset !== undefined) forgetVoiceChoices();
	if (data.voiceRecheck !== undefined && narration) {
		narration.error = undefined;
		render(true);
		await listedVoices(narration.synth);
	}
	if (data.voiceReset !== undefined || data.voiceRecheck !== undefined) refresh();
	if (data.voiceOffer) await provision(data.voiceOffer);
}

const voices = () => narration?.synth.getVoices() ?? [];

/** Report on the voices as the browser lists them now, show it, and give a served control its reading back. */
function render(pending: boolean): string {
	const lang = document.documentElement.lang;
	const names = new Intl.DisplayNames([lang], { type: 'language' });
	const list = (languages: string[]) =>
		new Intl.ListFormat(lang).format(languages.map((language) => names.of(language) ?? language)) || '—';
	const listed = voices();
	const choices = storedVoiceChoices();
	const servedByDownload = kept
		? Object.keys(PROVISIONED_CHOICES).filter((language) => choices[language] === PROVISIONED_CHOICES[language])
		: [];
	const report = reportVoices({
		supported: Boolean(narration),
		pending,
		voices: listed,
		languages: narration?.languagesOf(control) ?? [],
		served: servedByDownload,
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

	const [group, choice] = dialog.querySelectorAll('template');
	const play = choice.dataset.voicePlay ?? '';
	const focused = dialog.querySelector<HTMLElement>('[data-voice-groups] :focus')?.dataset;
	dialog.querySelector('[data-voice-groups]')?.replaceChildren(
		...[...new Set([...report.languages, ...CONTENT_LANGUAGES])].map((language) => {
			const shown = group.content.firstElementChild?.cloneNode(true) as HTMLElement;
			const [heading, , buttons, none, stop] = shown.children as HTMLCollectionOf<HTMLElement>;
			const local = listed.filter((voice) => voice.localService && primaryLanguage(voice.lang) === language);
			const automatic = localVoiceFor(listed, language);
			const downloaded = kept && PROVISIONED_CHOICES[language];
			const chosenDownload = downloaded && choices[language] === downloaded;
			const chosen = chosenDownload ? null : localVoiceFor(listed, language, choices[language]);
			const keptChoice = chosenDownload || chosen?.voiceURI === choices[language];
			const option = (uri: string, words: string, pressed: boolean, sampleUri: string) => {
				const pair = choice.content.firstElementChild?.cloneNode(true) as HTMLElement;
				const [pick, listen] = pair.children as HTMLCollectionOf<HTMLElement>;
				pick.textContent = words;
				pick.dataset.voiceLanguage = language;
				pick.dataset.voiceChoice = uri;
				pick.ariaPressed = String(pressed);
				listen.dataset.voicePlay = language;
				listen.dataset.voiceUri = sampleUri;
				listen.ariaLabel = `${play}: ${words}`;
				return pair;
			};
			heading.textContent = names.of(language) ?? language;
			buttons.append(
				...(automatic
					? [option('', `${choice.dataset.voiceAutomatic} (${automatic.name})`, !keptChoice, automatic.voiceURI)]
					: []),
				...local.map((voice) =>
					option(
						voice.voiceURI,
						`${voice.name} · ${voice.lang}`,
						Boolean(keptChoice && chosen === voice),
						voice.voiceURI,
					),
				),
				...(downloaded
					? [option(downloaded, choice.dataset.voiceDownloaded ?? '', Boolean(chosenDownload), downloaded)]
					: []),
			);
			none.hidden = local.length > 0 || Boolean(downloaded);
			stop.hidden = buttons.childElementCount === 0;
			return shown;
		}),
	);
	if (focused?.voiceLanguage)
		dialog
			.querySelector<HTMLElement>(
				`[data-voice-language="${focused.voiceLanguage}"][data-voice-choice="${CSS.escape(focused.voiceChoice ?? '')}"]`,
			)
			?.focus();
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

/**
 * The downloaded voice's part of the dialog: closed where the release stage does not open it,
 * unsupported where the browser cannot run it, otherwise its offer, progress, or the kept voice.
 * Reads only this browser's storage until the reader agrees.
 */
async function followProvisioned(): Promise<void> {
	const part = dialog.querySelector<HTMLElement>('[data-voice-provisioned]');
	if (!part) return;
	provisioned ??= await import('./provisioned-voice.ts');
	const module = provisioned;
	if (!module.supportsProvisionedVoice()) {
		part.dataset.voiceProvisioned = 'unsupported';
		return;
	}
	const keptBefore = await module.provisionedVoiceKept();
	const show = (state = module.provisionedVoice.state) => {
		const phase = state.phase;
		kept = state.stored || (keptBefore && phase === 'closed');
		part.dataset.voiceProvisioned =
			phase === 'checking' || phase === 'downloading' || phase === 'loading'
				? 'busy'
				: kept
					? 'kept'
					: phase === 'offer'
						? 'offer'
						: module.provisionedVoiceOpen()
							? 'absent'
							: 'closed';
		const said = (key: string) => part.querySelector(`[data-voice-said="${key}"]`)?.textContent ?? '';
		const status = part.querySelector<HTMLElement>('[data-voice-provisioned-status]');
		const progress = state.progress;
		if (status)
			status.textContent = progress
				? said(progress.total === null ? 'downloading_unknown' : 'downloading')
						.replace('{role}', said(`role_${progress.role}`))
						.replace('{received}', megabytes(progress.received))
						.replace('{total}', megabytes(progress.total ?? 0))
				: phase === 'failed' && state.failure
					? said(`failure_${state.failure.replaceAll('-', '_')}`)
					: said(phase);
		render(false);
	};
	unfollow?.();
	unfollow = module.followProvisionedVoice(show);
	show();
}

async function provision(step: string): Promise<void> {
	const module = provisioned;
	if (!module) return;
	const voice = module.provisionedVoice;
	if (step === 'offer') return voice.open();
	if (step === 'decline') return voice.decline();
	if (step === 'cancel') return voice.cancel();
	if (step === 'delete') {
		await voice.remove();
		for (const [language, choice] of Object.entries(PROVISIONED_CHOICES))
			if (storedVoiceChoices()[language] === choice) storeVoiceChoice(language, '');
		refresh();
		return;
	}
	if (step === 'download') {
		await voice.provision();
		const language = module.PROVISIONED_VOICE.language;
		if (voice.state.stored && !localVoiceFor(voices(), language))
			storeVoiceChoice(language, PROVISIONED_CHOICES[language] ?? '');
		refresh();
	}
}

function megabytes(bytes: number): string {
	return new Intl.NumberFormat(document.documentElement.lang, {
		style: 'unit',
		unit: 'megabyte',
		maximumFractionDigits: 1,
	}).format(bytes / 1e6);
}
