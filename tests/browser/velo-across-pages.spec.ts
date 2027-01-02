import { expect, type Page, test } from '@playwright/test';

/** The account and the stored conversation are MOCKED; the pages, links and navigation are real. */

test.use({ serviceWorkers: 'block' });

const CONVERSATION = {
	messages: [
		{ id: 'q1', role: 'user', content: 'What is the foundation?' },
		{ id: 'a1', role: 'assistant', content: 'Start with [the principles](/docs/foundation/principles).' },
	],
	turns: [
		{
			messageId: 'a1',
			surface: 'chatbot',
			outcome: 'completed',
			activations: [],
			citations: [],
			cited: [
				{
					state: 'cited',
					title: 'Architecture',
					path: '/docs/foundation/architecture',
					catalog: { surface: 'doc', anchor: null, breadcrumb: [], icon: 'i-lucide-book-open', badge: null },
				},
			],
			createdAt: '2027-01-02T09:00:00.000Z',
		},
	],
};

const velo = (page: Page) => page.getByRole('complementary', { name: 'Velo assistant' });
const answer = (page: Page) => velo(page).getByText('Start with');

async function openConversation(page: Page) {
	await page.addInitScript(() => localStorage.setItem('v10r:signed-in-until', String(Date.now() + 100_000)));
	await page.route('**/api/ai/conversations**', (route) =>
		route.fulfill({
			json: {
				data: route.request().url().endsWith('/conversations')
					? { items: [{ id: 'kept', title: 'Kept talk', updatedAt: new Date().toISOString() }] }
					: CONVERSATION,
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
	await page.goto('/impressum', { waitUntil: 'networkidle' });
	await page.keyboard.press('Control+j');
	await velo(page).getByRole('button', { name: 'Toggle history' }).click();
	await velo(page).getByRole('button', { name: 'Kept talk' }).click();
	await expect(answer(page)).toBeVisible();
}

test('beside the page, Velo stays open from link to link until the user closes it', async ({ page }) => {
	await openConversation(page);

	await velo(page).getByRole('link', { name: 'Doc: Architecture' }).click();
	await expect(page).toHaveURL(/\/docs\/foundation\/architecture$/);
	await expect(page.getByRole('heading', { level: 1, name: 'Architecture' })).toBeVisible();
	await expect(answer(page)).toBeVisible();

	await velo(page).getByRole('link', { name: 'the principles' }).click();
	await expect(page).toHaveURL(/\/docs\/foundation\/principles$/);
	await expect(answer(page)).toBeVisible();

	await page.getByRole('main').getByRole('link', { name: 'Home' }).first().click();
	await expect(page).toHaveURL(/\/$/);
	await expect(answer(page)).toBeVisible();

	await page.reload();
	await expect(answer(page)).toBeVisible();

	await velo(page).getByRole('button', { name: 'Close' }).click();
	await expect(velo(page)).toHaveCount(0);
	await page.reload({ waitUntil: 'networkidle' });
	await expect(velo(page)).toHaveCount(0);
});

test('a minimized Velo stays minimized across pages', async ({ page }) => {
	await openConversation(page);
	await velo(page).getByRole('button', { name: 'Minimize' }).click();
	await page.reload({ waitUntil: 'networkidle' });
	await expect(velo(page)).toBeHidden();
	await page.keyboard.press('Control+j');
	await expect(answer(page)).toBeVisible();
});

test('on a phone, the sheet steps aside for the page a link opens and comes back with one tap', async ({ page }) => {
	await page.setViewportSize({ width: 390, height: 844 });
	await openConversation(page);
	await velo(page).getByRole('link', { name: 'Doc: Architecture' }).click();
	await expect(page).toHaveURL(/\/docs\/foundation\/architecture$/);
	await expect(velo(page)).toBeHidden();
	await page.getByRole('button', { name: 'Resume Velo conversation' }).click();
	await expect(answer(page)).toBeVisible();
});
