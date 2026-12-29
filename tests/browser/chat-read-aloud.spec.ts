import { expect, type Page, test } from '@playwright/test';
import { ON_DEVICE, recordOf, type SpeechOptions, speech } from './speech-recorder.ts';

/**
 * Listening to a chat answer, on a production build. Speech, the model's stream and the stored
 * conversations are MOCKED: these specs show what is offered and spoken, not how it sounds.
 */

test.use({ serviceWorkers: 'block' });

type Row = { id: string; role: 'user' | 'assistant'; content: string };

const ENGLISH = 'The page is built once as a file, so a visit runs no server code.';
const RESTORED: Row[] = [
	{ id: 'q1', role: 'user', content: 'How is a public page served?' },
	{
		id: 'a1',
		role: 'assistant',
		content: `${ENGLISH}\n\n\`\`\`ts\nconst hidden = true;\n\`\`\`\n\n| Name | Cost |\n|---|---|\n| cell | 1 |`,
	},
	{ id: 'q2', role: 'user', content: 'Only the code, please.' },
	{ id: 'a2', role: 'assistant', content: '```ts\nexport const prerender = true;\n```' },
	{ id: 'q3', role: 'user', content: 'Und auf Deutsch?' },
	{
		id: 'a3',
		role: 'assistant',
		content:
			'Die Seite wird einmal als Datei gebaut, deshalb ist ein Besuch nicht teuer.\n\nDas ist auch für die Sprache der Seite so, und es bleibt mit jedem Besuch gleich.\n\n> The page is built once, and it is served to you from the edge.',
	},
];

async function openChat(page: Page, { voices = ON_DEVICE, ...options }: SpeechOptions = {}, path = '/impressum') {
	await speech(page, { voices, hold: true, ...options });
	await page.addInitScript(() => {
		localStorage.setItem('v10r:signed-in-until', String(Date.now() + 100_000));
		const send = window.fetch.bind(window);
		let stream: ReadableStreamDefaultController<Uint8Array>;
		const write = (text: string) => stream.enqueue(new TextEncoder().encode(`data: ${text}\n\n`));
		window.fetch = async (input, init) => {
			const url = input instanceof Request ? input.url : String(input);
			if (!url.includes('/api/ai/chatbot')) return send(input, init);
			const body = new ReadableStream<Uint8Array>({
				start: (controller) => {
					stream = controller;
				},
			});
			return new Response(body, {
				headers: { 'content-type': 'text/event-stream', 'x-vercel-ai-ui-message-stream': 'v1' },
			});
		};
		Object.assign(window, {
			answer: {
				frames: (...frames: object[]) => frames.map((frame) => write(JSON.stringify(frame))),
				end: () => {
					write('[DONE]');
					stream.close();
				},
			},
		});
	});
	await page.route('**/api/ai/conversations**', (route) =>
		route.fulfill({
			json: {
				data: route.request().url().endsWith('/conversations')
					? { items: [{ id: 'kept', title: 'Kept talk', updatedAt: new Date().toISOString() }] }
					: { messages: RESTORED, turns: [] },
			},
		}),
	);
	await page.route('**/api/account/shell**', (route) =>
		route.fulfill({
			json: {
				data: {
					session: {
						user: { id: 'reader-1', name: 'Ada', email: 'ada@example.test' },
						expiresAt: new Date(Date.now() + 7 * 24 * 3600 * 1000).toISOString(),
					},
					isAdmin: false,
					announcements: [],
				},
			},
		}),
	);
	await page.context().addCookies([{ name: 'v10r_consent', value: 'necessary', url: test.info().project.use.baseURL }]);
	await page.goto(path, { waitUntil: 'networkidle' });
	await page.getByRole('button', { name: /Velo/ }).first().click();
	const chat = page.getByRole('complementary', { name: 'Velo assistant' });
	await expect(chat).toBeVisible();
	return chat;
}

async function openRestored(page: Page, options?: SpeechOptions, path?: string) {
	const chat = await openChat(page, options, path);
	await chat.getByRole('button', { name: 'Toggle history' }).click();
	await chat.getByRole('button', { name: 'Kept talk' }).click();
	await expect(chat.locator('.chat-message')).toHaveCount(RESTORED.length);
	return chat;
}

const frames = (page: Page, ...sent: object[]) =>
	page.evaluate(
		(given) => (window as never as { answer: { frames(...frames: object[]): void } }).answer.frames(...given),
		sent,
	);
const endAnswer = (page: Page) => page.evaluate(() => (window as never as { answer: { end(): void } }).answer.end());
const endUtterance = (page: Page) =>
	page.evaluate(() => (window as never as { __speech: { end(): void } }).__speech.end());
const spokenCount = (page: Page, count: number) =>
	expect.poll(async () => (await recordOf(page)).spoken.length).toBe(count);
const controls = (chat: ReturnType<Page['locator']>) => chat.locator('[data-read-aloud]');

test('an answer offers its reading only once the whole turn has ended, and never starts it', async ({ page }) => {
	const chat = await openChat(page);
	await chat.getByRole('textbox').fill('How?');
	await chat.getByRole('button', { name: 'Send message' }).click();
	await expect(chat.getByText('How?')).toBeVisible();
	await frames(
		page,
		{ type: 'start', messageId: 'live' },
		{ type: 'text-start', id: 't1' },
		{ type: 'text-delta', id: 't1', delta: 'The first part is here, and it is done.' },
		{ type: 'text-end', id: 't1' },
		{ type: 'text-start', id: 't2' },
		{ type: 'text-delta', id: 't2', delta: 'The second part is still ' },
	);
	await expect(chat.getByText('The second part is still')).toBeVisible();
	await page.waitForTimeout(500);
	await expect(controls(chat)).toHaveCount(0);

	await frames(
		page,
		{ type: 'text-delta', id: 't2', delta: 'coming to you.' },
		{ type: 'text-end', id: 't2' },
		{ type: 'finish' },
	);
	await endAnswer(page);
	await expect(controls(chat)).toHaveCount(1);
	await expect(controls(chat)).toHaveAccessibleName('Read aloud: The first part is here, and it is done.');
	expect((await recordOf(page)).spoken).toEqual([]);

	await controls(chat).click();
	await spokenCount(page, 1);
	await endUtterance(page);
	await spokenCount(page, 2);
	expect((await recordOf(page)).spoken.map(({ text }) => text)).toEqual([
		'The first part is here, and it is done.',
		'The second part is still coming to you.',
	]);
});

test('a stopped answer offers the words that arrived', async ({ page }) => {
	const chat = await openChat(page);
	await chat.getByRole('textbox').fill('How?');
	await chat.getByRole('button', { name: 'Send message' }).click();
	await expect(chat.getByText('How?')).toBeVisible();
	await frames(
		page,
		{ type: 'start' },
		{ type: 'text-start', id: 't' },
		{ type: 'text-delta', id: 't', delta: ENGLISH },
	);
	await expect(chat.getByText(ENGLISH)).toBeVisible();
	await chat.getByRole('button', { name: 'Stop', exact: true }).click();
	await expect(controls(chat)).toHaveCount(1);
});

test('a restored conversation offers one control per answer with prose, none on questions or code', async ({
	page,
}) => {
	const chat = await openRestored(page);
	await expect(controls(chat)).toHaveCount(2);
	const messages = chat.locator('.chat-message');
	for (const [index, { role, id }] of RESTORED.entries())
		await expect(controls(messages.nth(index))).toHaveCount(role === 'assistant' && id !== 'a2' ? 1 : 0);
	expect((await recordOf(page)).spoken).toEqual([]);
});

test('code and tables stay unspoken; pause, speed, voice choice and Stop work beside the answer', async ({ page }) => {
	const chat = await openRestored(page);
	const control = controls(chat).first();
	await control.click();
	await spokenCount(page, 1);
	expect((await recordOf(page)).spoken[0]).toMatchObject({
		text: ENGLISH,
		lang: 'en',
		voice: 'Device English',
		rate: 1,
	});
	const player = chat.getByRole('group', { name: 'Reading controls' });
	await player.getByRole('button', { name: 'Pause' }).click();
	expect((await recordOf(page)).speaking).toBe(false);
	await player.getByRole('button', { name: 'Resume' }).click();
	await spokenCount(page, 2);
	await player.getByRole('button', { name: /^Speed/ }).click();
	await spokenCount(page, 3);
	expect((await recordOf(page)).spoken[2].rate).toBe(1.25);
	await player.getByRole('button', { name: 'Change voice' }).click();
	const assistance = page.locator('dialog[data-voice-assistance]');
	await expect(assistance).toBeVisible();
	expect((await recordOf(page)).speaking).toBe(false);
	await page.keyboard.press('Escape');
	await expect(assistance).toBeHidden();
	await expect(chat).toBeVisible();
	await player.getByRole('button', { name: 'Resume' }).click();
	await spokenCount(page, 4);
	await endUtterance(page);
	await expect(control).toHaveAttribute('data-read-aloud-state', 'idle');
	await expect(player).toHaveCount(0);
	await spokenCount(page, 4);

	await control.click();
	await spokenCount(page, 5);
	await expect(control).toHaveAccessibleName(/^Stop reading: /);
	await control.click();
	await expect(control).toHaveAttribute('data-read-aloud-state', 'idle');
	expect((await recordOf(page)).speaking).toBe(false);
});

test('each passage is read in its own language, whatever the page speaks', async ({ page }) => {
	const chat = await openRestored(page);
	await controls(chat).last().click();
	for (const count of [1, 2, 3]) {
		await spokenCount(page, count);
		await endUtterance(page);
	}
	expect((await recordOf(page)).spoken.map(({ lang, voice }) => [lang, voice])).toEqual([
		['de', 'Device German'],
		['de', 'Device German'],
		['en', 'Device English'],
	]);
});

test('a German page names the control in German and reads the English answer in English', async ({ page }) => {
	const chat = await openRestored(page, {}, '/de/impressum');
	await expect(controls(chat).first()).toHaveAccessibleName(/^Vorlesen: The page is built once/);
	await controls(chat).first().click();
	await spokenCount(page, 1);
	expect((await recordOf(page)).spoken[0].lang).toBe('en');
});

for (const way of ['Minimize', 'Close', 'New chat'])
	test(`${way} stops the reading`, async ({ page }) => {
		const chat = await openRestored(page);
		await controls(chat).first().click();
		await spokenCount(page, 1);
		await chat.getByRole('button', { name: way, exact: true }).click();
		await expect.poll(async () => (await recordOf(page)).speaking).toBe(false);
		await spokenCount(page, 1);
	});

test('starting the microphone stops the reading', async ({ page }) => {
	await page.addInitScript(() => {
		class Recognition {
			start() {}
			stop() {}
			abort() {}
			static async available() {
				return 'available';
			}
			static async install() {
				return true;
			}
		}
		Object.assign(Recognition.prototype, { processLocally: false });
		Object.assign(window, { SpeechRecognition: Recognition });
	});
	const chat = await openRestored(page);
	const control = controls(chat).first();
	await control.click();
	await spokenCount(page, 1);
	await chat.getByRole('button', { name: 'Dictate a message' }).click();
	await expect(chat.getByText('Your voice stays on this device')).toBeVisible();
	await expect.poll(async () => (await recordOf(page)).speaking).toBe(false);
	await expect(control).toHaveAttribute('data-read-aloud-state', 'idle');
});

test('a page and the chat share one reading, and closing the chat leaves the page’s alone', async ({ page }) => {
	const chat = await openRestored(page, {}, '/code-garden');
	const lead = page.locator('[data-read-aloud="garden-lead"]');
	await controls(chat).first().click();
	await spokenCount(page, 1);
	await lead.click();
	await expect(controls(chat).first()).toHaveAttribute('data-read-aloud-state', 'idle');
	await expect(lead).toHaveAttribute('data-read-aloud-state', 'reading');
	await chat.getByRole('button', { name: 'Minimize' }).click();
	await page.waitForTimeout(500);
	await expect(lead).toHaveAttribute('data-read-aloud-state', 'reading');
	expect((await recordOf(page)).speaking).toBe(true);
});

test('without an on-device voice the control offers Voice setup and nothing is spoken', async ({ page }) => {
	const chat = await openRestored(page, { voices: [{ name: 'Cloud English', lang: 'en-US', localService: false }] });
	const control = controls(chat).first();
	await control.click();
	await expect(page.locator('dialog[data-voice-assistance]')).toBeVisible();
	await expect(control).toHaveAttribute('data-read-aloud-state', 'unavailable');
	expect((await recordOf(page)).spoken).toEqual([]);
});
