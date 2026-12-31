import type { Page } from '@playwright/test';
import { expect, test } from './fixed-conditions.ts';
import { samplePost, serveTribe } from './tribe-sample.ts';

const PHONE = { width: 375, height: 812 };
const FIXTURE = '/src/lib/components/tribe/tribe-entry.fixture.ts';
const DRAWER_CODE = /TribeDrawer|tribe-conversation|tribe-requests/;

test.use({ actionTimeout: 10_000 });

test.beforeEach(async ({ request }) => {
	test.skip(!(await request.get(FIXTURE)).ok(), 'needs the dev server, which serves the source files');
});

async function showSeed(page: Page, props: Record<string, unknown> = {}, path = '/privacy') {
	await page.goto(path);
	await expect(async () => {
		await page.evaluate(
			async ([fixture, given]) => {
				document.querySelector('[data-testid=seed]')?.remove();
				const { mountTribeEntry } = await import(/* @vite-ignore */ fixture as string);
				mountTribeEntry(given);
			},
			[
				FIXTURE,
				{ seed: { type: 'pattern', id: 'comments' }, actions: ['discussion'], postCount: 0, ...props },
			] as const,
		);
		await expect(entry(page)).toBeVisible({ timeout: 2000 });
	}).toPass();
}

const entry = (page: Page) => page.getByTestId('seed').locator('button');
const drawer = (page: Page) => page.getByRole('dialog');

async function openTribe(page: Page) {
	await entry(page).click();
	await expect(drawer(page).getByTestId('tribe')).toHaveAttribute('aria-busy', 'false');
}

test('loads neither code nor data of the tribe before it is opened', async ({ page }) => {
	const sample = await serveTribe(page, { posts: [samplePost('one')] });
	const code: string[] = [];
	page.on('request', (request) => DRAWER_CODE.test(request.url()) && code.push(request.url()));
	await showSeed(page, { postCount: 7 });
	await expect(entry(page)).toHaveAccessibleName('Tribe: people talk about this page here, comments: 7');
	await entry(page).hover();
	await entry(page).focus();
	await page.waitForTimeout(500);
	expect(sample.requests).toEqual([]);
	expect(code).toEqual([]);

	await openTribe(page);
	expect(sample.requests).toEqual(['GET /api/tribe?type=pattern&id=comments']);
	expect(code.length).toBeGreaterThan(0);
	await expect(entry(page)).toHaveText('Tribe: people talk about this page here, comments: 1');
});

test('says so when the drawer cannot be loaded', async ({ page }) => {
	await showSeed(page);
	await page.route(/TribeDrawer/, (route) => route.abort());
	await entry(page).click();
	await expect(page.getByRole('status').filter({ hasText: 'This did not open. Please try again.' })).toBeVisible();
	await expect(drawer(page)).toHaveCount(0);
});

test('invites the first comment, and posts, edits and deletes it by keyboard', async ({ page }) => {
	const sample = await serveTribe(page);
	await showSeed(page);
	await entry(page).focus();
	await page.keyboard.press('Enter');
	const tribe = drawer(page);
	await expect(tribe).toHaveAccessibleName('Tribe');
	await expect(tribe).toContainText('The first comment can be yours.');
	const field = tribe.getByRole('textbox', { name: 'Your comment' });
	await field.focus();
	await page.keyboard.type('Hello there');
	await page.keyboard.press('Tab');
	await page.keyboard.press('Enter');

	await expect(tribe.getByRole('article', { name: 'Comment by You' })).toContainText('Hello there');
	await expect(tribe.getByRole('status').filter({ hasText: 'Your comment was posted.' })).toHaveCount(1);
	await expect(field).toBeFocused();
	await expect(field).toHaveValue('');
	await expect(tribe).toContainText('Members: 2');

	await tribe.getByRole('button', { name: 'Edit' }).press('Enter');
	const editor = tribe.getByRole('textbox', { name: 'Edit your comment' });
	await expect(editor).toBeFocused();
	await editor.fill('Hello again');
	await tribe.getByRole('button', { name: 'Save' }).press('Enter');
	await expect(tribe.getByRole('article')).toContainText('Hello again');
	await expect(tribe.getByRole('button', { name: 'Edit' })).toBeFocused();

	await tribe.getByRole('button', { name: 'Delete' }).press('Enter');
	const question = page.getByRole('dialog', { name: 'Delete this comment?' });
	await question.getByRole('button', { name: 'Delete' }).press('Enter');
	await expect(tribe).toContainText('The first comment can be yours.');
	expect(sample.posts).toEqual([]);

	await page.keyboard.press('Escape');
	await expect(tribe).toHaveCount(0);
	await expect(entry(page)).toBeFocused();
	await expect(entry(page)).toHaveText('Tribe: people talk about this page here, comments: 0');
});

test('lets everyone read, and asks for a sign-in to write', async ({ page }) => {
	await serveTribe(page, {
		isSignedIn: false,
		posts: [samplePost('one'), samplePost('two', { status: 'hidden', body: null }), samplePost('three')],
	});
	await showSeed(page);
	await openTribe(page);
	const tribe = drawer(page);
	await expect(tribe).toContainText('Words of one');
	await expect(tribe).toContainText('This comment is not shown.');
	await expect(tribe.getByRole('textbox')).toHaveCount(0);
	await expect(tribe.getByRole('button', { name: /Join|Edit|Delete/ })).toHaveCount(0);
	await expect(tribe.getByRole('link', { name: 'Sign in' })).toHaveAttribute('href', /\/auth\/login/);

	await expect(tribe.getByRole('article')).toHaveCount(2);
	await tribe.getByRole('button', { name: 'Show older comments' }).click();
	await expect(tribe.getByRole('article')).toHaveCount(3);
	await expect(tribe.getByRole('button', { name: 'Show older comments' })).toHaveCount(0);
});

test('offers another try when the tribe does not load, and keeps the words of a refused post', async ({ page }) => {
	const sample = await serveTribe(page, { posts: [samplePost('one')] });
	sample.refuseNext = [500, 'internal'];
	await showSeed(page);
	await openTribe(page);
	const tribe = drawer(page);
	await expect(tribe).toContainText('The conversation did not load');
	await tribe.getByRole('button', { name: 'Try again' }).click();
	await expect(tribe).toContainText('Words of one');

	const field = tribe.getByRole('textbox', { name: 'Your comment' });
	await field.fill('Not lost');
	sample.refuseNext = [429, 'rate_limited'];
	await tribe.getByRole('button', { name: 'Post' }).click();
	await expect(tribe.getByRole('alert')).toContainText('That was a lot at once.');
	sample.refuseNext = [401, 'unauthorized'];
	await tribe.getByRole('button', { name: 'Post' }).click();
	await expect(tribe.getByRole('alert').getByRole('link')).toHaveAttribute('target', '_blank');
	await expect(field).toHaveValue('Not lost');

	await page.keyboard.press('Escape');
	await openTribe(page);
	await expect(field).toHaveValue('Not lost');
	await tribe.getByRole('button', { name: 'Post' }).click();
	await expect(tribe).toContainText('Not lost');
});

test('shows nothing of an age restricted tribe', async ({ page }) => {
	const sample = await serveTribe(page, { posts: [samplePost('one')] });
	sample.refuseNext = [403, 'age_restricted'];
	await showSeed(page);
	await openTribe(page);
	await expect(drawer(page)).toContainText('Not shown because of your age');
	await expect(drawer(page)).not.toContainText('Words of one');
	await expect(drawer(page).getByRole('textbox')).toHaveCount(0);
});

test('takes the name from the app, and leaves out what the app has not switched on', async ({ page }) => {
	await serveTribe(page, { posts: [samplePost('one')] });
	await showSeed(page, { label: 'Hearth', purpose: 'the readers of this recipe', actions: [] });
	await expect(entry(page)).toHaveAccessibleName('Hearth: the readers of this recipe, comments: 0');
	await openTribe(page);
	await expect(page.getByRole('dialog', { name: 'Hearth' })).toBeVisible();
	await expect(drawer(page).getByRole('textbox')).toHaveCount(0);
	await expect(drawer(page).getByRole('article')).toHaveCount(0);
	await expect(drawer(page).locator('[data-tribe-action]')).toHaveCount(0);
});

test('puts the controls of switched on actions above the discussion, in the agreed order', async ({ page }) => {
	await serveTribe(page, { posts: [samplePost('one')] });
	await showSeed(page, { actions: ['follow', 'discussion', 'age'] });
	await openTribe(page);
	const controls = drawer(page).locator('[data-tribe-action]');
	await expect(controls).toHaveCount(2);
	expect(
		await controls.evaluateAll((places) => places.map((place) => (place as HTMLElement).dataset.tribeAction)),
	).toEqual(['age', 'follow']);
	const discussion = drawer(page).getByRole('region', { name: 'Conversation' });
	expect((await controls.last().boundingBox())?.y).toBeLessThan((await discussion.boundingBox())?.y ?? 0);
});

for (const [language, path] of [
	['English', '/privacy'],
	['German', '/de/privacy'],
	['Russian', '/ru/privacy'],
]) {
	test(`fits a phone in ${language}`, async ({ page }) => {
		await page.setViewportSize(PHONE);
		await serveTribe(page, {
			posts: [samplePost('one', { isOwn: true, createdAt: new Date().toISOString() }), samplePost('x'.repeat(200))],
		});
		await showSeed(page, {}, path);
		await openTribe(page);
		const box = await drawer(page).boundingBox();
		expect(box).toMatchObject({ x: 0, width: PHONE.width });
		expect((box?.y ?? 0) + (box?.height ?? 0)).toBeCloseTo(PHONE.height, 0);
		expect(await drawer(page).evaluate((shown) => shown.scrollWidth - shown.clientWidth)).toBeLessThanOrEqual(0);
		const scrolls = drawer(page).getByTestId('tribe').locator('..');
		expect(await scrolls.evaluate((area) => area.scrollWidth - area.clientWidth)).toBeLessThanOrEqual(0);
	});
}
