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
}

interface SpeechOptions {
	/** The voices listed; `localService` true means on-device. */
	voices?: Array<{ name: string; lang: string; localService: boolean; default?: boolean }>;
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
			onend: ((event: unknown) => void) | null;
			onerror: ((event: unknown) => void) | null;
		};
		const listeners = new Map<string, Set<(event: Event) => void>>();
		let listed = options.lateMs ? [] : (options.voices ?? []);
		let current: Utterance | null = null;
		const record = { spoken: [] as Array<Record<string, unknown>>, cancels: 0, speaking: false };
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
				listVoices: (voices: SpeechOptions['voices']) => {
					listed = voices ?? [];
					fire('voiceschanged');
				},
			},
			SpeechSynthesisUtterance: class {
				lang = '';
				voice = null;
				onend = null;
				onerror = null;
				constructor(public text: string) {}
			},
		});
		Object.defineProperty(window, 'speechSynthesis', {
			configurable: true,
			value: {
				getVoices: () => listed.map((voice) => ({ default: false, ...voice })),
				speak(utterance: Utterance) {
					record.spoken.push({ text: utterance.text, lang: utterance.lang, voice: utterance.voice?.name });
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

type SpeechRecord = { spoken: Spoken[]; cancels: number; speaking: boolean };
const recordOf = (page: Page) =>
	page.evaluate(() => (window as unknown as { __speech: { record: SpeechRecord } }).__speech.record);
const control = (page: Page, target: string) => page.locator(`[data-read-aloud="${target}"]`);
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
		await expect(control(page, 'garden-levels')).toHaveAttribute('data-read-aloud-state', 'idle');
		const levels = (await recordOf(page)).spoken.map((utterance) => utterance.text).join(' ');
		expect(levels).toMatch(/^Seven levels|^[^.]+\. Each level answers a narrower question/);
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
		await expect(lead).toHaveAttribute('aria-disabled', 'true');
		await expect(lead).toHaveAccessibleName(/^No voice on this device to read aloud: /);
		await expect(lead).toContainText('No voice');
		expect((await recordOf(page)).spoken).toEqual([]);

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

	test('a browser without speech synthesis shows the controls as unavailable and reads as before', async ({ page }) => {
		await speech(page, { absent: true });
		await open(page);
		await expect(control(page, 'garden-lead')).toHaveAttribute('data-read-aloud-state', 'unavailable');
		// aria-disabled, yet focusable and clickable so its name can say why nothing happens.
		await control(page, 'garden-lead').click({ force: true });
		await expect(control(page, 'garden-lead')).toHaveAttribute('data-read-aloud-state', 'unavailable');
		await expect(page.locator('#garden-lead p').first()).toBeVisible();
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
