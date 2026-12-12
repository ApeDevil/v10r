import { expect, type Page, test } from '@playwright/test';

/**
 * Read aloud, piloted on /code-garden (`docs/blueprint/design/read-aloud.md`): a ghost button in
 * the corner of the introduction and of each inventoried prose section reads that text with the
 * browser's own speech synthesis and an on-device voice.
 *
 * Playback here is MOCKED: an init script replaces `speechSynthesis` with a recorder that lists
 * what it was asked to say, in which language and with which voice, and ends or fails utterances on
 * command. These specs prove what is spoken and how the controls behave; they cannot prove sound.
 * Headless Chromium lists no voices at all, so real speech is checked by hand on a device.
 */

const PAGE = '/code-garden';

interface Spoken {
	text: string;
	lang: string;
	voice: string | undefined;
	rate: number;
}

interface SpeechOptions {
	/** The voices listed; `localService` true means on-device. `voiceURI` is the name unless given. */
	voices?: Array<{ name: string; lang: string; localService: boolean; default?: boolean; voiceURI?: string }>;
	/** List no voices until `voiceschanged`, after this many milliseconds. */
	lateMs?: number;
	/** Keep each utterance speaking until the spec ends it. */
	hold?: boolean;
	/** No speech synthesis at all. */
	absent?: boolean;
}

const ON_DEVICE = [
	{ name: 'Device English', lang: 'en-US', localService: true, default: true },
	{ name: 'Device German', lang: 'de-DE', localService: true },
	{ name: 'Device Russian', lang: 'ru-RU', localService: true },
];

function speech(page: Page, options: SpeechOptions = {}) {
	return page.addInitScript((options: SpeechOptions) => {
		if (options.absent) {
			delete (window as unknown as Record<string, unknown>).speechSynthesis;
			return;
		}
		type Utterance = {
			text: string;
			lang: string;
			voice: { name: string } | null;
			rate: number;
			onboundary: ((event: unknown) => void) | null;
			onend: ((event: unknown) => void) | null;
			onerror: ((event: unknown) => void) | null;
		};
		const listeners = new Map<string, Set<(event: Event) => void>>();
		let listed = options.lateMs ? [] : (options.voices ?? []);
		let current: Utterance | null = null;
		const record = { spoken: [] as Array<Record<string, unknown>>, cancels: 0, speaking: false, voiceLists: 0 };
		const fire = (type: string) => {
			for (const listener of listeners.get(type) ?? []) listener(new Event(type));
		};
		const settle = (how: 'end' | 'fail') => {
			const utterance = current;
			current = null;
			record.speaking = false;
			if (how === 'end') utterance?.onend?.({});
			else utterance?.onerror?.({ error: 'synthesis-failed' });
		};
		Object.assign(window, {
			__speech: {
				record,
				end: () => settle('end'),
				fail: () => settle('fail'),
				/** The voice reaches the word at this character of the utterance being spoken. */
				boundary: (charIndex: number) => current?.onboundary?.({ name: 'word', charIndex }),
				listVoices: (voices: SpeechOptions['voices']) => {
					listed = voices ?? [];
					fire('voiceschanged');
				},
			},
			SpeechSynthesisUtterance: class {
				lang = '';
				voice = null;
				rate = 1;
				onboundary = null;
				onend = null;
				onerror = null;
				constructor(public text: string) {}
			},
		});
		Object.defineProperty(window, 'speechSynthesis', {
			configurable: true,
			value: {
				getVoices: () => {
					record.voiceLists += 1;
					return listed.map((voice) => ({ default: false, voiceURI: voice.name, ...voice }));
				},
				speak(utterance: Utterance) {
					record.spoken.push({
						text: utterance.text,
						lang: utterance.lang,
						voice: utterance.voice?.name,
						rate: utterance.rate,
					});
					current = utterance;
					record.speaking = true;
					if (!options.hold)
						setTimeout(() => {
							if (current === utterance) settle('end');
						}, 5);
				},
				cancel() {
					record.cancels += 1;
					const utterance = current;
					current = null;
					record.speaking = false;
					utterance?.onerror?.({ error: 'interrupted' });
				},
				addEventListener(type: string, listener: (event: Event) => void) {
					listeners.set(type, (listeners.get(type) ?? new Set()).add(listener));
				},
				removeEventListener(type: string, listener: (event: Event) => void) {
					listeners.get(type)?.delete(listener);
				},
			},
		});
		if (options.lateMs)
			setTimeout(() => {
				listed = options.voices ?? [];
				fire('voiceschanged');
			}, options.lateMs);
	}, options);
}

type SpeechRecord = { spoken: Spoken[]; cancels: number; speaking: boolean; voiceLists: number };
const recordOf = (page: Page) =>
	page.evaluate(() => (window as unknown as { __speech: { record: SpeechRecord } }).__speech.record);
const control = (page: Page, target: string) => page.locator(`[data-read-aloud="${target}"]`);
const assistance = (page: Page) => page.locator('dialog[data-voice-assistance]');
const condition = (page: Page, name: string) =>
	assistance(page).locator(`.voice-condition [data-voice-when="${name}"]`);
const INTRO = 'garden-intro garden-credo';

async function open(page: Page, path = PAGE) {
	await page.goto(path);
	await expect(control(page, INTRO)).toBeVisible();
}

test.describe('Read aloud on /code-garden', () => {
	test('reveals one control per inventoried text once script runs', async ({ page }) => {
		await speech(page, { voices: ON_DEVICE });
		await open(page);
		const targets = await page
			.locator('[data-read-aloud]')
			.evaluateAll((controls) => controls.map((control) => control.getAttribute('data-read-aloud')));
		expect(targets).toEqual([
			INTRO,
			'garden-lead',
			'garden-facets',
			'garden-levels',
			'garden-knowledge',
			'garden-cycle',
			'garden-signals',
			'garden-evidence',
		]);
		await expect(control(page, INTRO)).toHaveAccessibleName('Read aloud: Self-Expressive Code Garden');
		await expect(control(page, 'garden-lead')).toBeVisible();
		await expect(control(page, 'garden-cycle')).toBeHidden(); // its perspective is not shown
	});

	test('reads the introduction in reading order and in each block’s own language', async ({ page }) => {
		await speech(page, { voices: ON_DEVICE, hold: true });
		await open(page, '/de/code-garden');
		await control(page, INTRO).click();
		await expect(control(page, INTRO)).toHaveAttribute('data-read-aloud-state', 'reading');
		await page.waitForFunction(
			() => (window as never as { __speech: { record: SpeechRecord } }).__speech.record.speaking,
		);
		for (let step = 0; step < 6; step += 1)
			await page.evaluate(() => (window as never as { __speech: { end(): void } }).__speech.end());
		const { spoken } = await recordOf(page);
		expect(spoken.map((utterance) => [utterance.lang, utterance.voice])).toEqual([
			['de', 'Device German'],
			['de', 'Device German'],
			['en', 'Device English'],
		]);
		const title = (await page.locator('#garden-intro h1').textContent())?.trim();
		expect(spoken[0].text).toBe(`${title}.`);
		expect(spoken[2].text).toMatch(/^Human intention guides growth/);
		// Not read: the breadcrumbs, the control itself, the "Credo" label.
		expect(spoken.map((utterance) => utterance.text).join(' ')).not.toMatch(/Startseite|Vorlesen|Credo /);
		await expect(control(page, INTRO)).toHaveAttribute('data-read-aloud-state', 'idle');
	});

	test('reads a section’s prose, not its code, drawings, tags or notes', async ({ page }) => {
		await speech(page, { voices: ON_DEVICE });
		await open(page, `${PAGE}#structure`);
		await control(page, 'garden-levels').click();
		// The narration loads on this first activation: the control is still idle until it has, so
		// wait for the reading itself, not for the state.
		const spokenText = async () => (await recordOf(page)).spoken.map((utterance) => utterance.text).join(' ');
		await expect.poll(spokenText).toMatch(/^Seven levels|^[^.]+\. Each level answers a narrower question/);
		await expect(control(page, 'garden-levels')).toHaveAttribute('data-read-aloud-state', 'idle');
		const levels = await spokenText();
		expect(levels).not.toMatch(/src\/|\.ts\b/);

		await page.locator('a[href="#philosophy"]').click();
		await control(page, 'garden-lead').click();
		await expect(control(page, 'garden-lead')).toHaveAttribute('data-read-aloud-state', 'idle');
		const lead = (await recordOf(page)).spoken.map((utterance) => utterance.text);
		expect(lead.join(' ')).not.toMatch(/Quoted in English|Open the doctrine/i);
		expect(lead.join(' ')).not.toMatch(/Ontology.*Cost Efficiency/); // the next section is not read
	});

	test('one reading at a time: Stop, switching, completion and failure all leave the controls true', async ({
		page,
	}) => {
		await speech(page, { voices: ON_DEVICE, hold: true });
		await open(page);
		const lead = control(page, 'garden-lead');
		const facets = control(page, 'garden-facets');

		await lead.click();
		await expect(lead).toHaveAttribute('data-read-aloud-state', 'reading');
		await expect(lead).toHaveAccessibleName(/^Stop reading: /);
		await expect(lead).toContainText('Stop');

		await facets.click();
		await expect(lead).toHaveAttribute('data-read-aloud-state', 'idle');
		await expect(facets).toHaveAttribute('data-read-aloud-state', 'reading');
		await expect(page.locator('[data-read-aloud-state="reading"]')).toHaveCount(1);

		await facets.click();
		await expect(facets).toHaveAttribute('data-read-aloud-state', 'idle');
		await expect(facets).toHaveAccessibleName(/^Read aloud: /);
		expect((await recordOf(page)).speaking).toBe(false);

		await lead.click();
		await page.evaluate(() => (window as never as { __speech: { fail(): void } }).__speech.fail());
		await expect(lead).toHaveAttribute('data-read-aloud-state', 'idle');
		await expect(condition(page, 'error')).toBeVisible();
		await expect(condition(page, 'error')).toContainText('synthesis-failed');
		await page.keyboard.press('Escape');
		await expect(assistance(page)).toBeHidden();
		await expect(lead).toBeFocused();
	});

	test('a change of perspective or route stops the reading', async ({ page }) => {
		await speech(page, { voices: ON_DEVICE, hold: true });
		await open(page);
		await control(page, 'garden-lead').click();
		await expect(control(page, 'garden-lead')).toHaveAttribute('data-read-aloud-state', 'reading');
		await page.locator('a[href="#health"]').click();
		await expect(control(page, 'garden-lead')).toHaveAttribute('data-read-aloud-state', 'idle');
		expect((await recordOf(page)).speaking).toBe(false);

		await control(page, 'garden-signals').click();
		await expect(control(page, 'garden-signals')).toHaveAttribute('data-read-aloud-state', 'reading');
		const before = (await recordOf(page)).cancels;
		await page.locator('.further a').first().click();
		await page.waitForURL((url) => !url.pathname.endsWith('/code-garden'));
		const after = await recordOf(page);
		expect(after.cancels).toBeGreaterThan(before);
		expect(after.speaking).toBe(false);
	});

	test('without an on-device voice it says so, never uses a network voice, and recovers when one appears', async ({
		page,
	}) => {
		await speech(page, { voices: [{ name: 'Cloud English', lang: 'en-US', localService: false, default: true }] });
		await open(page);
		const lead = control(page, 'garden-lead');
		await lead.click();
		await expect(lead).toHaveAttribute('data-read-aloud-state', 'unavailable');
		await expect(lead).not.toHaveAttribute('aria-disabled');
		await expect(lead).toHaveAccessibleName(/^Voice setup, no on-device voice yet to read aloud: /);
		await expect(lead).toContainText('Voice setup');
		await expect(condition(page, 'remote')).toBeVisible();
		expect((await recordOf(page)).spoken).toEqual([]);
		await page.keyboard.press('Escape');

		await page.evaluate(
			(voices) => (window as never as { __speech: { listVoices(v: unknown): void } }).__speech.listVoices(voices),
			ON_DEVICE,
		);
		await expect(lead).toHaveAttribute('data-read-aloud-state', 'idle');
		await lead.click();
		await expect.poll(async () => (await recordOf(page)).spoken.length).toBeGreaterThan(0);
		expect((await recordOf(page)).spoken.every((utterance) => utterance.voice === 'Device English')).toBe(true);
	});

	test('waits for voices a browser lists late', async ({ page }) => {
		await speech(page, { voices: ON_DEVICE, lateMs: 400 });
		await open(page);
		await control(page, 'garden-lead').click();
		await expect.poll(async () => (await recordOf(page)).spoken.length).toBeGreaterThan(0);
		await expect(control(page, 'garden-lead')).not.toHaveAttribute('data-read-aloud-state', 'unavailable');
	});

	test('a browser without speech synthesis offers Voice setup and reads as before', async ({ page }) => {
		await speech(page, { absent: true });
		await open(page);
		await expect(control(page, 'garden-lead')).toHaveAttribute('data-read-aloud-state', 'unavailable');
		await expect(page.locator('#garden-lead p').first()).toBeVisible();
		await control(page, 'garden-lead').click();
		await expect(condition(page, 'unsupported')).toBeVisible();
		await expect(control(page, 'garden-lead')).toHaveAttribute('data-read-aloud-state', 'unavailable');
	});

	test('keyboard: reachable, visibly focused, started and stopped from the keyboard', async ({ page }) => {
		await speech(page, { voices: ON_DEVICE, hold: true });
		await open(page);
		const lead = control(page, 'garden-lead');
		await lead.focus();
		await page.keyboard.press('Shift+Tab');
		await page.keyboard.press('Tab');
		await expect(lead).toBeFocused();
		expect(await lead.evaluate((element) => element.matches(':focus-visible'))).toBe(true);
		const ring = await lead.evaluate((element) => getComputedStyle(element).boxShadow);
		expect(ring).not.toBe('none');
		await page.keyboard.press('Enter');
		await expect(lead).toHaveAttribute('data-read-aloud-state', 'reading');
		await page.keyboard.press('Space');
		await expect(lead).toHaveAttribute('data-read-aloud-state', 'idle');
	});

	test('asks the network for nothing but its own script', async ({ page }) => {
		await speech(page, { voices: ON_DEVICE });
		await open(page);
		// Let the page's own idle work (prefetches, the landing beacon) finish first: it is not reading.
		await page.waitForLoadState('networkidle');
		// The landing beacon goes at min(1.5 s, first interaction) (`#lib/analytics/landing-ping.ts`).
		await page.waitForTimeout(1600);
		const requests: string[] = [];
		page.on('request', (request) => requests.push(request.url()));
		await control(page, 'garden-lead').click();
		await expect.poll(async () => (await recordOf(page)).spoken.length).toBeGreaterThan(0);
		await control(page, INTRO).click();
		await expect(control(page, INTRO)).toHaveAttribute('data-read-aloud-state', 'idle');
		const origin = new URL(page.url()).origin;
		for (const url of requests) expect(url).toMatch(new RegExp(`^${origin}/_app/immutable/.+\\.js$`));
	});

	for (const { name, viewport, locale } of [
		{ name: 'desktop', viewport: { width: 1440, height: 1000 }, locale: '' },
		{ name: 'phone, Russian', viewport: { width: 360, height: 780 }, locale: '/ru' },
		{ name: 'phone, German', viewport: { width: 320, height: 700 }, locale: '/de' },
	])
		test(`sits in the corner of its text without overlap or overflow (${name})`, async ({ page }) => {
			await page.setViewportSize(viewport);
			await speech(page, { voices: ON_DEVICE });
			await open(page, `${locale}${PAGE}`);
			for (const target of ['garden-lead', 'garden-facets']) {
				const box = await control(page, target).boundingBox();
				const heading = await page.locator(`#${target} h2`).boundingBox();
				expect(box && heading).toBeTruthy();
				if (!box || !heading) continue;
				expect(box.height).toBeGreaterThanOrEqual(24);
				expect(box.width).toBeGreaterThanOrEqual(24);
				expect(box.x + box.width).toBeLessThanOrEqual(viewport.width);
				// Beside the heading, on its row, never over it.
				expect(box.x).toBeGreaterThanOrEqual(heading.x + heading.width - 1);
				expect(Math.abs(box.y + box.height / 2 - (heading.y + heading.height / 2))).toBeLessThan(box.height);
			}
			const intro = await control(page, INTRO).boundingBox();
			expect(intro && intro.x + intro.width).toBeLessThanOrEqual(viewport.width);
			expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(viewport.width);
		});

	test('on a touch screen the target is at least 44 px', async ({ browser }) => {
		const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
		const page = await context.newPage();
		await speech(page, { voices: ON_DEVICE });
		await open(page);
		const box = await control(page, 'garden-lead').boundingBox();
		expect(box?.height).toBeGreaterThanOrEqual(44);
		expect(box?.width).toBeGreaterThanOrEqual(44);
		await expect(control(page, 'garden-lead')).toHaveAccessibleName(/^Read aloud: /);
		await context.close();
	});

	test('without script: no control, and fragments still choose the perspective', async ({ browser }) => {
		const context = await browser.newContext({ javaScriptEnabled: false });
		const page = await context.newPage();
		await page.goto(`${PAGE}#health`);
		await expect(page.locator('#health')).toBeVisible();
		await expect(page.locator('#philosophy')).toBeHidden();
		await expect(page.locator('#garden-signals p').first()).toBeVisible();
		await expect(page.locator('[data-read-aloud]:visible')).toHaveCount(0);
		await context.close();
	});
});

/**
 * Adaptive Content Narration: the markdown pipeline offers a control on each substantial section of
 * every document it renders (`src/lib/server/blog/rehype-narration.ts`), and `MarkdownProse` wires
 * them. Docs are written in English on every locale; workflow tutorials in the reader's language.
 */
test.describe('Adaptive Content Narration on markdown pages', () => {
	const DOC = '/docs/foundation/cost-efficient-design';
	const TUTORIAL = '/de/workflows/ai-project-folder';
	const sectionControl = (page: Page, heading: string) =>
		page.locator(`.read-aloud-head:has(#${heading}) [data-read-aloud]`);

	async function openDoc(page: Page, path = DOC) {
		await page.goto(path);
		await expect(page.locator('.markdown-prose .read-aloud-head [data-read-aloud]').first()).toBeVisible();
	}

	test('offers one control per substantial section, beside its heading, and none on a short one', async ({ page }) => {
		await speech(page, { voices: ON_DEVICE });
		await openDoc(page);
		const placed = await page.locator('.markdown-prose .read-aloud-head [data-read-aloud]').evaluateAll((controls) =>
			controls.map((control) => ({
				target: control.getAttribute('data-read-aloud'),
				heading: control.parentElement?.firstElementChild?.id,
				rank: control.parentElement?.firstElementChild?.localName,
			})),
		);
		expect(placed.length).toBeGreaterThan(5);
		for (const { target, heading, rank } of placed) {
			expect(target).toBe(heading);
			expect(rank).toBe('h2');
		}
		expect(new Set(placed.map((entry) => entry.target)).size).toBe(placed.length);
		// "Adopting it in another project" is two sentences and a link: no control. Subsections never get one.
		await expect(page.locator('.markdown-prose h2#adopting-it-in-another-project')).toBeVisible();
		await expect(sectionControl(page, 'adopting-it-in-another-project')).toHaveCount(0);
		await expect(page.locator('.markdown-prose .read-aloud-head > h3')).toHaveCount(0);
		await expect(sectionControl(page, 'the-model')).toHaveAccessibleName('Read aloud: The model');
	});

	test('reads its section in order, subsections included, and stops before the next section', async ({ page }) => {
		await speech(page, { voices: ON_DEVICE });
		await openDoc(page, '/de/docs/foundation/cost-efficient-design');
		const movement = sectionControl(page, 'data-movement-and-data-computation');
		// The document is English on /de too: its control and its voice are English.
		await expect(movement).toHaveAccessibleName('Read aloud: Data movement and data computation');
		await movement.click();
		await expect(movement).toHaveAttribute('data-read-aloud-state', 'reading');
		await expect(movement).toHaveAttribute('data-read-aloud-state', 'idle', { timeout: 15_000 });
		const { spoken } = await recordOf(page);
		expect(spoken[0].text).toBe('Data movement and data computation.');
		expect(spoken.every((utterance) => utterance.lang === 'en' && utterance.voice === 'Device English')).toBe(true);
		const texts = spoken.map((utterance) => utterance.text);
		expect(texts).toContain('One page view, measured.'); // its subsection, read with it
		expect(texts).not.toContain('The patterns.'); // the next section is not
		expect(texts.join(' ')).not.toMatch(/Read aloud|Vorlesen/);
	});

	test('a tutorial reads in its own language, with controls in that language', async ({ page }) => {
		await speech(page, { voices: ON_DEVICE });
		await openDoc(page, TUTORIAL);
		const first = page.locator('.markdown-prose .read-aloud-head [data-read-aloud]').first();
		await expect(first).toHaveAccessibleName(/^Vorlesen: /);
		await expect(first).toContainText('Vorlesen');
		await first.click();
		await expect.poll(async () => (await recordOf(page)).spoken.length).toBeGreaterThan(0);
		expect((await recordOf(page)).spoken.every((utterance) => utterance.voice === 'Device German')).toBe(true);
	});

	test('one reading at a time, and a client navigation to another document stops it and wires the new one', async ({
		page,
	}) => {
		await speech(page, { voices: ON_DEVICE, hold: true });
		await openDoc(page);
		const [first, second] = [sectionControl(page, 'always-on'), sectionControl(page, 'the-model')];
		await first.click();
		await expect(first).toHaveAttribute('data-read-aloud-state', 'reading');
		await second.click();
		await expect(first).toHaveAttribute('data-read-aloud-state', 'idle');
		await expect(page.locator('[data-read-aloud-state="reading"]')).toHaveCount(1);

		// A client navigation to another document of the same route: the same viewer, new HTML.
		const before = (await recordOf(page)).cancels;
		await page.evaluate(() => {
			const link = Object.assign(document.createElement('a'), { href: '/docs/foundation/self-expressive-project' });
			link.textContent = 'next document';
			document.querySelector('.markdown-prose')?.prepend(link);
		});
		await page.getByRole('link', { name: 'next document' }).click();
		await page.waitForURL('**/docs/foundation/self-expressive-project');
		await expect.poll(async () => (await recordOf(page)).cancels).toBeGreaterThan(before);
		expect((await recordOf(page)).speaking).toBe(false);
		await expect(page.locator('[data-read-aloud-state="reading"]')).toHaveCount(0);
		const next = page.locator('.markdown-prose .read-aloud-head [data-read-aloud]').first();
		await expect(next).toBeVisible();
		await next.click();
		await expect(next).toHaveAttribute('data-read-aloud-state', 'reading');
		await expect(page.locator('[data-read-aloud-state="reading"]')).toHaveCount(1);
	});

	test('without an on-device voice it says so and speaks nothing', async ({ page }) => {
		await speech(page, { voices: [{ name: 'Cloud English', lang: 'en-US', localService: false, default: true }] });
		await openDoc(page);
		await sectionControl(page, 'the-model').click();
		await expect(sectionControl(page, 'the-model')).toHaveAttribute('data-read-aloud-state', 'unavailable');
		await expect(condition(page, 'remote')).toBeVisible();
		expect((await recordOf(page)).spoken).toEqual([]);
	});

	test('asks the network for nothing but its own script', async ({ page }) => {
		await speech(page, { voices: ON_DEVICE });
		await openDoc(page);
		await page.waitForLoadState('networkidle');
		await page.waitForTimeout(1600);
		const requests: string[] = [];
		page.on('request', (request) => requests.push(request.url()));
		await sectionControl(page, 'the-model').click();
		await expect.poll(async () => (await recordOf(page)).spoken.length).toBeGreaterThan(0);
		const origin = new URL(page.url()).origin;
		for (const url of requests) expect(url).toMatch(new RegExp(`^${origin}/_app/immutable/.+\\.js$`));
	});

	test('keyboard and a phone: focusable, 44 px on touch, beside its heading without overflow', async ({ browser }) => {
		const context = await browser.newContext({ viewport: { width: 360, height: 780 }, hasTouch: true, isMobile: true });
		const page = await context.newPage();
		await speech(page, { voices: ON_DEVICE, hold: true });
		await openDoc(page, '/ru/workflows/ai-project-folder');
		const first = page.locator('.markdown-prose .read-aloud-head [data-read-aloud]').first();
		const box = await first.boundingBox();
		const heading = await first.evaluate((control) =>
			control.parentElement?.firstElementChild?.getBoundingClientRect().toJSON(),
		);
		expect(box?.height).toBeGreaterThanOrEqual(44);
		expect(box?.width).toBeGreaterThanOrEqual(44);
		expect(box && heading && box.x).toBeGreaterThanOrEqual(heading.x + heading.width - 1);
		expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
		await first.focus();
		await page.keyboard.press('Enter');
		await expect(first).toHaveAttribute('data-read-aloud-state', 'reading');
		await page.keyboard.press('Space');
		await expect(first).toHaveAttribute('data-read-aloud-state', 'idle');
		await context.close();
	});

	test('without script: no control, and the document reads as before', async ({ browser }) => {
		const context = await browser.newContext({ javaScriptEnabled: false });
		const page = await context.newPage();
		await page.goto(DOC);
		await expect(page.locator('.markdown-prose h2#the-model')).toBeVisible();
		await expect(page.locator('.markdown-prose p').first()).toBeVisible();
		await expect(page.locator('[data-read-aloud]:visible')).toHaveCount(0);
		await context.close();
	});
});

test.describe('Listening to a whole document', () => {
	const DOC = '/docs/foundation/cost-efficient-design';
	const whole = (page: Page) => page.locator('[data-read-aloud-whole]');
	const texts = async (page: Page) => (await recordOf(page)).spoken.map((utterance) => utterance.text);

	test('reads the document from its title through its last section, once, without code or tables', async ({ page }) => {
		await speech(page, { voices: ON_DEVICE });
		await page.goto(DOC);
		const control = whole(page);
		await expect(control).toBeVisible();
		await expect(control).toContainText('Listen to document');
		await expect(control).toHaveAccessibleName(/^Listen to the whole document: Cost-Efficient Design/);
		// Placed before the text, apart from the section controls beside their headings.
		await expect(page.locator('.markdown-prose > .read-aloud-whole:first-child [data-read-aloud-whole]')).toHaveCount(
			1,
		);
		await control.click();
		await expect(control).toHaveAttribute('data-read-aloud-state', 'reading');
		await expect(control).toHaveAttribute('data-read-aloud-state', 'idle', { timeout: 30_000 });
		const reading = await texts(page);
		const title = await page.locator('#reading-head h1').innerText();
		expect(reading[0]).toBe(`${title}.`.replace('..', '.'));
		const headings = await page.locator('.markdown-prose h2').allInnerTexts();
		// Every section, short ones and the last included, in document order.
		const at = headings.map((heading) => reading.indexOf(heading.endsWith('.') ? heading : `${heading}.`));
		expect(at.every((index) => index > 0)).toBe(true);
		expect([...at].sort((a, b) => a - b)).toEqual(at);
		expect(reading.join(' ')).not.toMatch(/Read aloud|Listen to document|```/);
		// Table cells and code listings are never an utterance of their own.
		const cells = await page.locator('.markdown-prose :is(td, th, pre)').allInnerTexts();
		for (const cell of cells.filter((text) => text.trim().length > 3))
			expect(reading).not.toContain(cell.trim().endsWith('.') ? cell.trim() : `${cell.trim()}.`);
		// The description and a lead that repeats it word for word are spoken once.
		for (const [index, text] of reading.entries()) if (index > 0) expect(text).not.toBe(reading[index - 1]);

		// A section's reading is a part of the whole: each of its blocks is spoken exactly once in it.
		await page.locator('.read-aloud-head:has(#the-model) [data-read-aloud]').click();
		await expect(page.locator('.read-aloud-head:has(#the-model) [data-read-aloud]')).toHaveAttribute(
			'data-read-aloud-state',
			'idle',
			{ timeout: 15_000 },
		);
		const section = (await texts(page)).slice(reading.length);
		for (const block of section) expect(reading.filter((text) => text === block)).toHaveLength(1);
	});

	test('one reading at a time between the document and its sections, and leaving stops it', async ({ page }) => {
		await speech(page, { voices: ON_DEVICE, hold: true });
		await page.goto(DOC);
		const control = whole(page);
		const section = page.locator('.read-aloud-head:has(#the-model) [data-read-aloud]');
		await control.click();
		await expect(control).toHaveAttribute('data-read-aloud-state', 'reading');
		await expect(control).toHaveAccessibleName(/^Stop listening to the document: /);
		await section.click();
		await expect(control).toHaveAttribute('data-read-aloud-state', 'idle');
		await expect(section).toHaveAttribute('data-read-aloud-state', 'reading');
		await control.click();
		await expect(section).toHaveAttribute('data-read-aloud-state', 'idle');
		await expect(page.locator('[data-read-aloud-state="reading"]')).toHaveCount(1);
		await control.click();
		await expect(page.locator('[data-read-aloud-state="reading"]')).toHaveCount(0);
		expect((await recordOf(page)).speaking).toBe(false);
		await control.click();
		const before = (await recordOf(page)).cancels;
		await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pagehide')));
		await expect.poll(async () => (await recordOf(page)).cancels).toBeGreaterThan(before);
		await expect(control).toHaveAttribute('data-read-aloud-state', 'idle');
	});

	test('a document whose sections are all short still offers it, and reads them all', async ({ page }) => {
		await speech(page, { voices: ON_DEVICE });
		await page.goto('/docs/blueprint/app-shell/empty-states');
		await expect(whole(page)).toBeVisible();
		await expect(page.locator('.read-aloud-head [data-read-aloud]')).toHaveCount(0);
		await whole(page).click();
		// The narration loads on this first activation: wait for the reading, then for its end.
		await expect.poll(async () => (await recordOf(page)).spoken.length).toBeGreaterThan(0);
		await expect(whole(page)).toHaveAttribute('data-read-aloud-state', 'idle', { timeout: 15_000 });
		const spoken = await texts(page);
		for (const heading of await page.locator('.markdown-prose h2').allInnerTexts())
			expect(spoken).toContain(heading.endsWith('.') ? heading : `${heading}.`);
	});

	test('on /de and /ru the English document speaks English, its title included; a tutorial its own language', async ({
		page,
	}) => {
		await speech(page, { voices: ON_DEVICE });
		await page.goto(`/ru${DOC}`);
		await expect(whole(page)).toHaveAccessibleName(/^Listen to the whole document: /);
		await whole(page).click();
		await expect.poll(async () => (await recordOf(page)).spoken.length).toBeGreaterThan(3);
		expect((await recordOf(page)).spoken.every((utterance) => utterance.lang === 'en')).toBe(true);
		await speech(page, { voices: ON_DEVICE });
		await page.goto('/de/workflows/ai-project-folder');
		await expect(whole(page)).toHaveAccessibleName(/^Ganzes Dokument anhören: /);
		await expect(whole(page)).toContainText('Dokument anhören');
	});

	test('a phone: the control fits, is 44 px, and the page does not overflow', async ({ browser }) => {
		const context = await browser.newContext({ viewport: { width: 360, height: 780 }, hasTouch: true, isMobile: true });
		const page = await context.newPage();
		await speech(page, { voices: ON_DEVICE });
		await page.goto(DOC);
		await expect(whole(page)).toBeVisible();
		const box = await whole(page).boundingBox();
		expect(box?.height).toBeGreaterThanOrEqual(44);
		expect(box && box.x + box.width).toBeLessThanOrEqual(360);
		expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
		await context.close();
	});

	test('without script it is not there', async ({ browser }) => {
		const context = await browser.newContext({ javaScriptEnabled: false });
		const page = await context.newPage();
		await page.goto(DOC);
		await expect(page.locator('#reading-head h1')).toBeVisible();
		await expect(page.locator('[data-read-aloud]:visible')).toHaveCount(0);
		await context.close();
	});
});

test.describe('Composed pages: /ced and the landing page', () => {
	test('/ced: each perspective reads whole, only the open one, and switching stops it', async ({ page }) => {
		await speech(page, { voices: ON_DEVICE, hold: true });
		await page.goto('/ced');
		const overview = page.locator('[data-read-aloud="overview"]');
		await expect(overview).toBeVisible();
		await expect(overview).toHaveAccessibleName('Read aloud: Overview');
		// Sections decided from the drawn text: substantial ones carry a control, beside their heading.
		const sections = page.locator('#overview .read-aloud-head [data-read-aloud]');
		expect(await sections.count()).toBeGreaterThan(0);
		await expect(page.locator('[data-read-aloud="flow"]')).toBeHidden();
		await overview.click();
		await expect(overview).toHaveAttribute('data-read-aloud-state', 'reading');
		await page.locator('a[data-for="flow"]').click();
		await expect(overview).toHaveAttribute('data-read-aloud-state', 'idle');
		expect((await recordOf(page)).speaking).toBe(false);
		const flow = page.locator('[data-read-aloud="flow"]');
		await expect(flow).toBeVisible();
		await flow.click();
		await expect(flow).toHaveAttribute('data-read-aloud-state', 'reading');
		await expect(page.locator('[data-read-aloud-state="reading"]')).toHaveCount(1);
	});

	test('/ced: a perspective reading is its own text only, in each block’s language', async ({ page }) => {
		await speech(page, { voices: ON_DEVICE });
		await page.goto('/de/ced#flow');
		const flow = page.locator('[data-read-aloud="flow"]');
		await expect(flow).toBeVisible();
		await flow.click();
		await expect(flow).toHaveAttribute('data-read-aloud-state', 'idle', { timeout: 20_000 });
		const { spoken } = await recordOf(page);
		const question = await page.locator('#flow .question').innerText();
		expect(spoken[0].text.startsWith(question.slice(0, 20))).toBe(true);
		const overviewText = await page.locator('#purpose p').first().textContent();
		expect(spoken.map((u) => u.text).join(' ')).not.toContain((overviewText ?? '').slice(0, 40));
		expect(spoken.map((u) => u.text).join(' ')).not.toContain('DYNAMIC_PUBLIC_ROUTES');
		expect(new Set(spoken.map((u) => u.lang)).has('de')).toBe(true);
	});

	for (const [locale, name] of [
		['', 'Read aloud: INSTANTIATE'],
		['/de', /^Vorlesen: /],
		['/ru', /^Читать вслух: /],
	] as const)
		test(`the landing page reads what v10r is (${locale || '/en'})`, async ({ page }) => {
			await speech(page, { voices: ON_DEVICE });
			await page.goto(locale || '/');
			const control = page.locator('[data-read-aloud="home-instances-intro home-instances-description"]');
			await expect(control).toBeVisible();
			await expect(control).toHaveAccessibleName(name);
			await expect(page.locator('[data-read-aloud]:visible')).toHaveCount(2);
			await control.click();
			await expect.poll(async () => (await recordOf(page)).spoken.length).toBe(3);
			await expect(control).toHaveAttribute('data-read-aloud-state', 'idle');
			const spoken = (await recordOf(page)).spoken.map((u) => u.text);
			expect(spoken[2]).toBe(await page.locator('#home-instances-description').innerText());
			expect(spoken.join(' ')).not.toContain('v10r(');
		});

	test('the landing narrative reads its lede and every step, in order', async ({ page }) => {
		await speech(page, { voices: ON_DEVICE });
		await page.goto('/');
		const control = page.locator('[data-emergence] [data-read-aloud]');
		await expect(control).toBeVisible();
		await expect(control).toHaveAccessibleName('Read aloud: FROM COMPLEXITY TO ORDER');
		await control.click();
		await expect.poll(async () => (await recordOf(page)).spoken.length).toBeGreaterThan(0);
		await expect(control).toHaveAttribute('data-read-aloud-state', 'idle', { timeout: 20_000 });
		const spoken = (await recordOf(page)).spoken.map((u) => u.text).join(' ');
		const first = await page.locator('#emergence-complexity-body').innerText();
		const last = await page.locator('#emergence-foundations-body').innerText();
		expect(spoken.startsWith(await page.locator('#emergence-lede').innerText())).toBe(true);
		expect(spoken.indexOf(first.slice(0, 40))).toBeLessThan(spoken.indexOf(last.slice(0, 40)));
		expect(spoken).not.toContain('·');
	});

	for (const [name, viewport] of [
		['phone', { width: 360, height: 780 }],
		['desktop', { width: 1280, height: 900 }],
	] as const)
		test(`fits on a ${name}: /ced and the landing page`, async ({ browser }) => {
			const context = await browser.newContext({ viewport, hasTouch: name === 'phone', isMobile: name === 'phone' });
			const page = await context.newPage();
			await speech(page, { voices: ON_DEVICE });
			for (const [path, target] of [
				['/ced', 'overview'],
				['/', 'home-instances-intro home-instances-description'],
			]) {
				await page.goto(path);
				const placed = page.locator(`[data-read-aloud="${target}"]`);
				await expect(placed).toBeVisible();
				const box = await placed.boundingBox();
				expect(box && box.x + box.width).toBeLessThanOrEqual(viewport.width);
				if (name === 'phone') expect(box?.height).toBeGreaterThanOrEqual(44);
				expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(viewport.width);
			}
			await context.close();
		});
});

test.describe('Pause, resume and reading speed', () => {
	const DOC = '/docs/foundation/cost-efficient-design';
	const section = (page: Page, heading: string) => page.locator(`.read-aloud-head:has(#${heading}) [data-read-aloud]`);
	const controls = (page: Page) => page.locator('.read-aloud-player');
	const pause = (page: Page) => controls(page).locator('[data-read-aloud-pause]');
	const speed = (page: Page) => controls(page).locator('[data-read-aloud-speed]');
	const say = {
		end: (page: Page) => page.evaluate(() => (window as never as { __speech: { end(): void } }).__speech.end()),
		boundary: (page: Page, at: number) =>
			page.evaluate(
				(at) => (window as never as { __speech: { boundary(at: number): void } }).__speech.boundary(at),
				at,
			),
	};
	const spoken = async (page: Page) => (await recordOf(page)).spoken;

	async function startReading(page: Page, heading = 'the-model') {
		await page.goto(DOC);
		await section(page, heading).click();
		await expect(section(page, heading)).toHaveAttribute('data-read-aloud-state', 'reading');
		await expect.poll(async () => (await spoken(page)).length).toBe(1);
	}

	test('a quiet page shows no reading controls; a reading shows one group beside its control', async ({ page }) => {
		await speech(page, { voices: ON_DEVICE, hold: true });
		await page.goto(DOC);
		await expect(section(page, 'the-model')).toBeVisible();
		await expect(controls(page)).toHaveCount(0);
		await section(page, 'the-model').click();
		await expect(controls(page)).toHaveCount(1);
		await expect(controls(page)).toHaveAccessibleName('Reading controls');
		await expect(page.locator('.read-aloud-head:has(#the-model) .read-aloud-player')).toBeVisible();
		await expect(pause(page)).toHaveAccessibleName('Pause');
		await expect(speed(page)).toHaveAccessibleName('Speed 1×');
		expect((await spoken(page))[0].rate).toBe(1);
		await section(page, 'the-model').click();
		await expect(controls(page)).toHaveCount(0);
		expect((await recordOf(page)).speaking).toBe(false);
	});

	test('pause stops the voice; resume speaks on from the word it reached, skipping and repeating nothing', async ({
		page,
	}) => {
		await speech(page, { voices: ON_DEVICE, hold: true });
		await startReading(page);
		await say.end(page); // the heading
		await expect.poll(async () => (await spoken(page)).length).toBe(2);
		const block = (await spoken(page))[1].text;
		const word = block.indexOf(' ', 20) + 1;
		await say.boundary(page, word);

		await pause(page).click();
		await expect(pause(page)).toHaveAccessibleName('Resume');
		await expect(pause(page)).toHaveAccessibleName('Resume');
		// Still one reading: its control offers Stop, and nothing speaks.
		await expect(section(page, 'the-model')).toHaveAttribute('data-read-aloud-state', 'reading');
		expect((await recordOf(page)).speaking).toBe(false);
		await page.waitForTimeout(100);
		expect(await spoken(page)).toHaveLength(2);

		await pause(page).click();
		await expect(pause(page)).toHaveAccessibleName('Pause');
		await expect.poll(async () => (await spoken(page)).length).toBe(3);
		expect((await spoken(page))[2].text).toBe(block.slice(word));

		// A second pause in the resumed part counts from where it resumed.
		const again = (await spoken(page))[2].text.indexOf(' ', 5) + 1;
		await say.boundary(page, again);
		await pause(page).click();
		await pause(page).click();
		await expect.poll(async () => (await spoken(page)).length).toBe(4);
		expect((await spoken(page))[3].text).toBe(block.slice(word + again));

		// Then the reading goes on with the next block, from its start.
		await say.end(page);
		await expect.poll(async () => (await spoken(page)).length).toBe(5);
		const texts = (await spoken(page)).map((utterance) => utterance.text);
		expect(texts[4]).not.toBe(texts[3]);
	});

	test('a voice that reports no word boundaries resumes at the start of its block', async ({ page }) => {
		await speech(page, { voices: ON_DEVICE, hold: true });
		await startReading(page);
		const heading = (await spoken(page))[0].text;
		await pause(page).click();
		await pause(page).click();
		await expect.poll(async () => (await spoken(page)).length).toBe(2);
		expect((await spoken(page))[1].text).toBe(heading);
	});

	test('the speed steps through a small range, applies at once from the word reached, and stays for the page', async ({
		page,
	}) => {
		await speech(page, { voices: ON_DEVICE, hold: true });
		await startReading(page);
		await say.end(page);
		await expect.poll(async () => (await spoken(page)).length).toBe(2);
		const block = (await spoken(page))[1].text;
		const word = block.indexOf(' ', 10) + 1;
		await say.boundary(page, word);

		await speed(page).click();
		await expect(speed(page)).toHaveAccessibleName('Speed 1.25×');
		await expect.poll(async () => (await spoken(page)).length).toBe(3);
		expect((await spoken(page))[2]).toMatchObject({ text: block.slice(word), rate: 1.25 });

		// While paused, a new speed speaks nothing; it applies on resume.
		await pause(page).click();
		await speed(page).click();
		await expect(speed(page)).toHaveAccessibleName('Speed 1.5×');
		await page.waitForTimeout(100);
		expect(await spoken(page)).toHaveLength(3);
		await pause(page).click();
		await expect.poll(async () => (await spoken(page)).length).toBe(4);
		expect((await spoken(page))[3]).toMatchObject({ text: block.slice(word), rate: 1.5 });

		await speed(page).click();
		await expect(speed(page)).toHaveAccessibleName('Speed 0.75×');
		await speed(page).click();
		await expect(speed(page)).toHaveAccessibleName('Speed 1×');
		await speed(page).click();

		// The next reading on the page starts at the speed the reader chose.
		await section(page, 'always-on').click();
		await expect(speed(page)).toHaveAccessibleName('Speed 1.25×');
		await expect.poll(async () => (await spoken(page)).at(-1)?.rate).toBe(1.25);
	});

	test('stop, another control, completion and navigation end a paused reading and its controls', async ({ page }) => {
		await speech(page, { voices: ON_DEVICE, hold: true });
		await startReading(page);
		await pause(page).click();
		await section(page, 'the-model').click(); // Stop
		await expect(section(page, 'the-model')).toHaveAttribute('data-read-aloud-state', 'idle');
		await expect(controls(page)).toHaveCount(0);

		await section(page, 'the-model').click();
		await pause(page).click();
		await section(page, 'always-on').click();
		await expect(section(page, 'the-model')).toHaveAttribute('data-read-aloud-state', 'idle');
		await expect(section(page, 'always-on')).toHaveAttribute('data-read-aloud-state', 'reading');
		await expect(controls(page)).toHaveCount(1);
		await expect(pause(page)).toHaveAccessibleName('Pause');
		await expect(page.locator('.read-aloud-head:has(#always-on) .read-aloud-player')).toHaveCount(1);

		// Completion with the focus on a reading control returns it to the control that read.
		await speed(page).focus();
		const blocks = (await spoken(page)).length;
		for (let step = 0; step < 60 && (await controls(page).count()) > 0; step += 1) await say.end(page);
		await expect(controls(page)).toHaveCount(0);
		expect((await spoken(page)).length).toBeGreaterThan(blocks);
		await expect(section(page, 'always-on')).toBeFocused();

		await section(page, 'the-model').click();
		await pause(page).click();
		await page.goto('/docs/foundation/self-expressive-project');
		expect((await recordOf(page)).speaking).toBe(false);
		await expect(controls(page)).toHaveCount(0);
	});

	test('keyboard: the reading controls follow their control and work with Enter and Space', async ({ page }) => {
		await speech(page, { voices: ON_DEVICE, hold: true });
		await page.goto(DOC);
		const model = section(page, 'the-model');
		await expect(model).toBeVisible();
		await model.focus();
		await page.keyboard.press('Enter');
		await expect(model).toHaveAttribute('data-read-aloud-state', 'reading');
		await page.keyboard.press('Tab');
		await expect(pause(page)).toBeFocused();
		await page.keyboard.press('Enter');
		await expect(pause(page)).toHaveAccessibleName('Resume');
		await page.keyboard.press('Space');
		await expect(pause(page)).toHaveAccessibleName('Pause');
		await page.keyboard.press('Tab');
		await expect(speed(page)).toBeFocused();
		await page.keyboard.press('Space');
		await expect(speed(page)).toHaveAccessibleName('Speed 1.25×');
	});

	test('every narrated family carries the reading controls in its language', async ({ page }) => {
		await speech(page, { voices: ON_DEVICE, hold: true });
		for (const [path, target, group, words] of [
			['/de/workflows/ai-project-folder', null, 'Vorlesen steuern', 'Tempo 1×'],
			['/code-garden', 'garden-intro garden-credo', 'Reading controls', 'Speed 1×'],
			['/ru', 'home-instances-intro home-instances-description', 'Управление чтением', 'Скорость 1×'],
			['/ced', 'overview', 'Reading controls', 'Speed 1×'],
		] as const) {
			await page.goto(path);
			const start = target
				? page.locator(`[data-read-aloud="${target}"]`)
				: page.locator('.markdown-prose .read-aloud-head [data-read-aloud]').first();
			await start.click();
			await expect(controls(page)).toHaveAccessibleName(group);
			await expect(speed(page)).toHaveAccessibleName(words);
			await start.click();
			await expect(controls(page)).toHaveCount(0);
		}
	});

	test('without speech synthesis there are no reading controls', async ({ page }) => {
		await speech(page, { absent: true });
		await page.goto(DOC);
		await expect(section(page, 'the-model')).toHaveAttribute('data-read-aloud-state', 'unavailable');
		await section(page, 'the-model').click();
		await expect(condition(page, 'unsupported')).toBeVisible();
		await expect(controls(page)).toHaveCount(0);
	});

	for (const [name, viewport, path] of [
		['phone, German', { width: 320, height: 700 }, '/de/docs/foundation/cost-efficient-design'],
		['phone, the whole document', { width: 360, height: 780 }, DOC],
	] as const)
		test(`on a ${name} the reading controls fit, are 44 px and never overflow`, async ({ browser }) => {
			const context = await browser.newContext({ viewport, hasTouch: true, isMobile: true });
			const page = await context.newPage();
			await speech(page, { voices: ON_DEVICE, hold: true });
			await page.goto(path);
			const start = name.includes('whole') ? page.locator('[data-read-aloud-whole]') : section(page, 'the-model');
			await start.click();
			await expect(controls(page)).toBeVisible();
			for (const button of [pause(page), speed(page), controls(page).locator('[data-read-aloud-settings]')]) {
				const box = await button.boundingBox();
				expect(box && box.x + box.width).toBeLessThanOrEqual(viewport.width);
				expect(box?.height).toBeGreaterThanOrEqual(44);
				expect(box?.width).toBeGreaterThanOrEqual(44);
			}
			// Beneath the control it belongs to, never over it.
			const [own, group] = [await start.boundingBox(), await controls(page).boundingBox()];
			expect(group && own && group.y).toBeGreaterThanOrEqual((own?.y ?? 0) + (own?.height ?? 0) - 1);
			expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(viewport.width);
			await context.close();
		});
});

test.describe('Composed pages: /assurance', () => {
	test('each perspective reads whole and its sections are offered by the policy; switching stops it', async ({
		page,
	}) => {
		await speech(page, { voices: ON_DEVICE, hold: true });
		await page.goto('/assurance');
		const distinctions = page.locator('[data-read-aloud="distinctions"]');
		await expect(distinctions).toBeVisible();
		await expect(distinctions).toHaveAccessibleName('Read aloud: Distinctions');
		await expect(page.locator('#distinctions [data-read-aloud="limits-heading"]')).toBeVisible();
		await expect(page.locator('[data-read-aloud="factors-heading"]')).toHaveCount(0);
		await distinctions.click();
		await expect(distinctions).toHaveAttribute('data-read-aloud-state', 'reading');
		await page.locator('nav a[href="#risk"]').click();
		await expect(distinctions).toHaveAttribute('data-read-aloud-state', 'idle');
		expect((await recordOf(page)).speaking).toBe(false);
		await expect(page.locator('[data-read-aloud="risk"]')).toBeVisible();
	});

	test('a section reading is its own text, without the formula, in each block\u2019s language', async ({ page }) => {
		await speech(page, { voices: ON_DEVICE });
		await page.goto('/ru/assurance#invariant');
		const section = page.locator('[data-read-aloud="invariant-heading"]');
		await expect(section).toBeVisible();
		await section.click();
		await expect.poll(async () => (await recordOf(page)).spoken.length).toBeGreaterThan(0);
		await expect(section).toHaveAttribute('data-read-aloud-state', 'idle', { timeout: 20_000 });
		const spoken = (await recordOf(page)).spoken;
		const text = spoken.map((u) => u.text).join(' ');
		expect(text).toContain('Take the locale prefix of a path.');
		expect(text).not.toContain('read(write(p, l))');
		expect(text).not.toContain('Every page path the build emits');
		const langs = new Set(spoken.map((u) => u.lang));
		expect(langs.has('en')).toBe(true);
		expect(langs.has('ru')).toBe(true);
	});
});

test.describe('Composed pages: the Architecture Studio overview', () => {
	const STUDIO = '/studio/architecture';
	const DRAWN = ['principles-title', 'cost-title', 'fit-title', 'labs-title'];

	test('offers a control beside each substantial drawn section and none on the decision records', async ({ page }) => {
		await speech(page, { voices: ON_DEVICE });
		await page.goto(STUDIO);
		await expect(control(page, 'principles-title')).toBeVisible();
		const placed = page.locator('.read-aloud-head [data-read-aloud]');
		expect(await placed.evaluateAll((all) => all.map((each) => each.getAttribute('data-read-aloud')))).toEqual(DRAWN);
		await expect(control(page, 'principles-title')).toHaveAccessibleName('Read aloud: Principles');
		await expect(
			page.locator('#decisions-title ~ * [data-read-aloud], #decisions-title + [data-read-aloud]'),
		).toHaveCount(0);
	});

	test('reads the principles in order and stops before the decision records', async ({ page }) => {
		await speech(page, { voices: ON_DEVICE });
		await page.goto(STUDIO);
		const principles = control(page, 'principles-title');
		await expect(principles).toBeVisible();
		await principles.click();
		await expect(principles).toHaveAttribute('data-read-aloud-state', 'idle', { timeout: 20_000 });
		const spoken = (await recordOf(page)).spoken.map((u) => u.text);
		const rules = await page.locator('ol.principles li').allInnerTexts();
		expect(spoken).toHaveLength(rules.length + 2);
		expect(spoken.slice(2)).toEqual(rules);
		expect(spoken.join(' ')).not.toContain(await page.locator('#decisions-title').innerText());
	});

	test('on /de the controls and the principles speak German, the English lab text English', async ({ page }) => {
		await speech(page, { voices: ON_DEVICE });
		await page.goto(`/de${STUDIO}`);
		const principles = control(page, 'principles-title');
		await expect(principles).toHaveAccessibleName(/^Vorlesen: /);
		await principles.click();
		await expect(principles).toHaveAttribute('data-read-aloud-state', 'idle', { timeout: 20_000 });
		expect(new Set((await recordOf(page)).spoken.map((u) => u.lang))).toEqual(new Set(['de']));
		const labs = control(page, 'labs-title');
		await labs.click();
		await expect(labs).toHaveAttribute('data-read-aloud-state', 'idle', { timeout: 20_000 });
		const langs = new Set((await recordOf(page)).spoken.map((u) => u.lang));
		expect(langs.has('de') && langs.has('en')).toBe(true);
	});

	test('one reading at a time, and moving to another mode stops it', async ({ page }) => {
		await speech(page, { voices: ON_DEVICE, hold: true });
		await page.goto(STUDIO);
		const principles = control(page, 'principles-title');
		await expect(principles).toBeVisible();
		await principles.click();
		await expect(principles).toHaveAttribute('data-read-aloud-state', 'reading');
		await control(page, 'labs-title').click();
		await expect(page.locator('[data-read-aloud-state="reading"]')).toHaveCount(1);
		await expect(principles).toHaveAttribute('data-read-aloud-state', 'idle');
		await page.locator(`a[href$="${STUDIO}/explore"]`).first().click();
		await expect(page).toHaveURL(/\/explore$/);
		await expect.poll(async () => (await recordOf(page)).speaking).toBe(false);
	});

	for (const [name, viewport] of [
		['phone', { width: 360, height: 780 }],
		['desktop', { width: 1280, height: 900 }],
	] as const)
		test(`fits on a ${name}`, async ({ browser }) => {
			const context = await browser.newContext({ viewport, hasTouch: name === 'phone', isMobile: name === 'phone' });
			const page = await context.newPage();
			await speech(page, { voices: ON_DEVICE });
			await page.goto(STUDIO);
			for (const target of DRAWN) {
				const placed = control(page, target);
				await placed.scrollIntoViewIfNeeded();
				await expect(placed).toBeVisible();
				const box = await placed.boundingBox();
				expect(box && box.x + box.width).toBeLessThanOrEqual(viewport.width);
				if (name === 'phone') expect(box?.height).toBeGreaterThanOrEqual(44);
			}
			expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(viewport.width);
			await context.close();
		});

	test('without script: no control, and the sections read as before', async ({ browser }) => {
		const context = await browser.newContext({ javaScriptEnabled: false });
		const page = await context.newPage();
		await page.goto(STUDIO);
		await expect(page.locator('ol.principles li')).toHaveCount(10);
		await expect(page.locator('[data-read-aloud]:visible')).toHaveCount(0);
		await context.close();
	});
});

test.describe('Voice Assistance', () => {
	const DOC = '/docs/foundation/cost-efficient-design';
	const section = (page: Page, heading: string) => page.locator(`.read-aloud-head:has(#${heading}) [data-read-aloud]`);
	const player = (page: Page) => page.locator('.read-aloud-player');
	const view = (page: Page, name: string) => assistance(page).locator(`details[data-voice-view="${name}"]`);
	const platform = (page: Page, name: string) => assistance(page).locator(`details[data-voice-platform~="${name}"]`);
	const listVoices = (page: Page, voices: SpeechOptions['voices']) =>
		page.evaluate(
			(voices) => (window as never as { __speech: { listVoices(v: unknown): void } }).__speech.listVoices(voices),
			voices,
		);
	const TWO_ENGLISH = [
		...ON_DEVICE,
		{ name: 'Device English Two', lang: 'en-GB', localService: true },
		{ name: 'Cloud English', lang: 'en-US', localService: false },
	];

	test('loads nothing and lists no voices before a reader asks', async ({ page }) => {
		await speech(page, { voices: ON_DEVICE });
		const requests: string[] = [];
		page.on('request', (request) => requests.push(request.url()));
		await open(page);
		await page.waitForLoadState('networkidle');
		expect(requests.filter((url) => url.includes('voice-assistance'))).toEqual([]);
		await expect(page.locator('dialog[data-voice-assistance]')).toHaveCount(0);
		expect((await recordOf(page)).voiceLists).toBe(0);
	});

	test('a missing voice opens one dialog with the condition and a way back, never a network voice', async ({
		page,
	}) => {
		await speech(page, { voices: [{ name: 'Cloud English', lang: 'en-US', localService: false, default: true }] });
		await open(page);
		await page.waitForLoadState('networkidle');
		await page.waitForTimeout(1600);
		const requests: string[] = [];
		page.on('request', (request) => requests.push(request.url()));
		const lead = control(page, 'garden-lead');
		await lead.click();
		await expect(assistance(page)).toBeVisible();
		await expect(assistance(page)).toHaveAccessibleName('Voice assistance');
		await expect(condition(page, 'remote')).toBeVisible();
		await expect(view(page, 'setup')).toHaveAttribute('open');
		await expect(view(page, 'status')).not.toHaveAttribute('open');
		await view(page, 'status').locator('summary').click();
		await expect(view(page, 'status').locator('[data-voice-unless="unsupported"]')).toBeVisible();
		await expect(view(page, 'status').locator('dd [data-voice-when="unsupported"]')).toBeHidden();
		await expect(view(page, 'status')).toContainText(/Online voices \(never used\)\s*1/);
		await expect(view(page, 'status')).toContainText(/On-device voices\s*0/);
		const origin = new URL(page.url()).origin;
		for (const url of requests)
			expect(url).toMatch(new RegExp(`^${origin}/(_app/immutable/.+\\.js|api/voice-assistance/en)$`));
		expect((await recordOf(page)).spoken).toEqual([]);

		await page.keyboard.press('Escape');
		await expect(assistance(page)).toBeHidden();
		await expect(lead).toBeFocused();
		await page.keyboard.press('Enter');
		await expect(assistance(page)).toBeVisible();
		await expect(page.locator('dialog[data-voice-assistance]')).toHaveCount(1);

		await listVoices(page, ON_DEVICE);
		await expect(condition(page, 'ready')).toBeVisible();
		await expect(condition(page, 'remote')).toBeHidden();
		await expect(lead).toHaveAttribute('data-read-aloud-state', 'idle');
		await assistance(page).getByRole('button', { name: 'Back to reading' }).click();
		await expect(assistance(page)).toBeHidden();
		await expect(lead).toBeFocused();
		expect((await recordOf(page)).spoken).toEqual([]);
		await lead.click();
		await expect.poll(async () => (await recordOf(page)).spoken.length).toBeGreaterThan(0);
	});

	test('names each missing language of a mixed-language text in the page’s language', async ({ page }) => {
		await speech(page, { voices: [ON_DEVICE[0]] });
		await open(page, '/de/code-garden');
		await control(page, INTRO).click();
		await expect(condition(page, 'missing')).toBeVisible();
		await expect(condition(page, 'missing')).toContainText('Deutsch');
		await expect(condition(page, 'missing')).not.toContainText('Englisch');
		await view(page, 'status').locator('summary').click();
		await expect(view(page, 'status')).toContainText(/Sprachen dieses Textes\s*Deutsch und Englisch/);
	});

	test('Check voices again waits for a late list and gives the control its reading back', async ({ page }) => {
		await speech(page, { voices: [] });
		await open(page);
		const lead = control(page, 'garden-lead');
		await lead.click();
		await expect(condition(page, 'empty')).toBeVisible();
		await assistance(page).getByRole('button', { name: 'Check voices again' }).click();
		await expect(condition(page, 'pending')).toBeVisible();
		await listVoices(page, ON_DEVICE);
		await expect(condition(page, 'ready')).toBeVisible();
		await expect(lead).toHaveAttribute('data-read-aloud-state', 'idle');
		await expect(lead).toHaveAccessibleName(/^Read aloud: /);
	});

	test('setup shows the system the browser reports, and the reader can choose another', async ({ browser }) => {
		const context = await browser.newContext({
			userAgent: 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0 Safari/537.36',
		});
		const page = await context.newPage();
		await speech(page, { voices: [] });
		await open(page);
		await control(page, 'garden-lead').click();
		await expect(platform(page, 'Linux')).toHaveAttribute('open');
		await expect(platform(page, 'Linux').getByText('google-chrome --enable-speech-dispatcher')).toBeVisible();
		await expect(platform(page, 'Linux').getByText('spd-say "Hello"')).toBeVisible();
		await platform(page, 'Windows').locator('summary').click();
		await expect(platform(page, 'Windows')).toHaveAttribute('open');
		await expect(platform(page, 'Linux').getByText('spd-say "Hello"')).toBeHidden();
		await context.close();
	});

	test('the reading controls open the voice settings, paused; a chosen voice previews, persists and reads', async ({
		page,
	}) => {
		await speech(page, { voices: TWO_ENGLISH, hold: true });
		await page.goto(DOC);
		await section(page, 'the-model').click();
		await expect.poll(async () => (await recordOf(page)).spoken.length).toBe(1);
		await player(page).locator('[data-read-aloud-settings]').click();
		await expect(assistance(page)).toBeVisible();
		await expect(player(page).locator('[data-read-aloud-pause]')).toHaveAccessibleName('Resume');
		expect((await recordOf(page)).speaking).toBe(false);
		await expect(view(page, 'voices')).toHaveAttribute('open');

		const english = view(page, 'voices').locator('.voice-group').first();
		await expect(english.locator('h3')).toHaveText('English');
		await expect(english.getByRole('button', { name: /^Automatic \(Device English\)$/ })).toHaveAttribute(
			'aria-pressed',
			'true',
		);
		await expect(english.getByRole('button', { name: /Cloud English/ })).toHaveCount(0);
		await english.getByRole('button', { name: 'Device English Two · en-GB' }).click();
		await expect(english.getByRole('button', { name: 'Device English Two · en-GB' })).toHaveAttribute(
			'aria-pressed',
			'true',
		);
		await english.getByRole('button', { name: 'Preview' }).click();
		const preview = (await recordOf(page)).spoken.at(-1);
		expect(preview).toMatchObject({ text: 'This is how this voice reads aloud.', voice: 'Device English Two' });
		await expect(view(page, 'voices').locator('.voice-group h3')).toHaveText(['English', 'German', 'Russian']);

		await page.keyboard.press('Escape');
		await expect(player(page).locator('[data-read-aloud-settings]')).toBeFocused();
		expect((await recordOf(page)).spoken.length).toBe(2);
		await player(page).locator('[data-read-aloud-pause]').click();
		await expect.poll(async () => (await recordOf(page)).spoken.at(-1)?.voice).toBe('Device English Two');

		await page.reload();
		await section(page, 'the-model').click();
		await expect.poll(async () => (await recordOf(page)).spoken.at(-1)?.voice).toBe('Device English Two');
		await player(page).locator('[data-read-aloud-settings]').click();
		await view(page, 'voices').getByRole('button', { name: 'Reset all to automatic' }).click();
		await expect(view(page, 'voices').getByRole('button', { name: /^Automatic \(Device English\)$/ })).toHaveAttribute(
			'aria-pressed',
			'true',
		);
	});

	test('a stored voice that is gone, foreign or unreadable falls back to automatic', async ({ page }) => {
		await speech(page, { voices: ON_DEVICE, hold: true });
		await page.addInitScript(() =>
			localStorage.setItem('v10r:read-aloud-voices', JSON.stringify({ en: 'Device German', de: 'gone', ru: 7 })),
		);
		await page.goto(DOC);
		await section(page, 'the-model').click();
		await expect.poll(async () => (await recordOf(page)).spoken.at(-1)?.voice).toBe('Device English');
		await page.addInitScript(() => localStorage.setItem('v10r:read-aloud-voices', '{broken'));
		await page.reload();
		await section(page, 'the-model').click();
		await expect.poll(async () => (await recordOf(page)).spoken.at(-1)?.voice).toBe('Device English');
	});

	test('a phone: the dialog fits, scrolls inside itself and its buttons are 44 px', async ({ browser }) => {
		const viewport = { width: 360, height: 700 };
		const context = await browser.newContext({ viewport, hasTouch: true, isMobile: true });
		const page = await context.newPage();
		await speech(page, { voices: [] });
		await open(page, '/ru/code-garden');
		await control(page, 'garden-lead').tap();
		await expect(assistance(page)).toBeVisible();
		await expect(assistance(page)).toHaveAccessibleName('Помощь с голосом');
		const box = await assistance(page).boundingBox();
		if (!box) throw new Error('the dialog has no box');
		expect(box.x).toBeGreaterThanOrEqual(0);
		expect(box.x + box.width).toBeLessThanOrEqual(viewport.width);
		expect(box.height).toBeLessThanOrEqual(viewport.height);
		for (const button of await assistance(page).getByRole('button').all()) {
			if (!(await button.isVisible())) continue;
			expect((await button.boundingBox())?.height).toBeGreaterThanOrEqual(44);
		}
		expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(viewport.width);
		await assistance(page).getByRole('button', { name: 'Закрыть' }).tap();
		await expect(assistance(page)).toBeHidden();
		await context.close();
	});
});
