import { type BrowserContext, expect, type Page, type Route, test } from '@playwright/test';

const PAGE = '/showcases/forms/advanced/draft';
const WORK = 'Ten minutes of work that nobody wants to type again.';

const subject = (page: Page) => page.getByLabel('Subject');
const message = (page: Page) => page.getByLabel('Message');
const restore = (page: Page) => page.getByRole('button', { name: 'Restore draft' });

async function openForm(page: Page) {
	await page.goto(PAGE);
	await expect(async () => {
		await subject(page).fill('Report');
		await expect(page.getByText('Draft kept in this browser')).toBeVisible({ timeout: 700 });
	}).toPass();
}

async function reopened(context: BrowserContext) {
	const page = await context.newPage();
	await page.goto(PAGE);
	await expect(page.getByText('Unsent draft')).toBeVisible();
	return page;
}

function heldSubmit(page: Page, answer: (route: Route) => Promise<void>) {
	let release!: () => void;
	const held = new Promise<void>((resolve) => {
		release = resolve;
	});
	const arrived = page.waitForRequest((request) => request.method() === 'POST' && request.url().includes(PAGE));
	return page
		.route(`**${PAGE}*`, async (route) => {
			if (route.request().method() !== 'POST') return route.continue();
			await held;
			await answer(route);
		})
		.then(() => ({ arrived, release }));
}

test('a crash in the middle of typing loses nothing that was on the page', async ({ page, context }) => {
	await openForm(page);
	await message(page).pressSequentially(WORK, { delay: 40 });
	const devtools = await context.newCDPSession(page);
	const crashed = page.waitForEvent('crash');
	devtools.send('Page.crash').catch(() => {});
	await crashed;

	const next = await reopened(context);
	await expect(message(next)).toHaveValue('');
	await restore(next).click();
	await expect(subject(next)).toHaveValue('Report');
	await expect(message(next)).toHaveValue(WORK);
});

test('what is typed while the form is being sent stays on the form and survives a reload', async ({ page }) => {
	await openForm(page);
	await message(page).fill('Sent text.');
	const { arrived, release } = await heldSubmit(page, (route) => route.continue());
	await page.getByRole('button', { name: 'Send' }).click();
	await arrived;
	await message(page).pressSequentially(' Typed later.');
	release();
	await expect(page.getByText('Sent. The draft is gone.')).toBeVisible();
	await expect(subject(page)).toHaveValue('');
	await expect(message(page)).toHaveValue('Sent text. Typed later.');

	await page.reload();
	await restore(page).click();
	await expect(message(page)).toHaveValue('Sent text. Typed later.');
});

test('a refused submit takes nothing off the form, not even what was typed while it ran', async ({ page }) => {
	await openForm(page);
	await message(page).fill('Sent text.');
	const { arrived, release } = await heldSubmit(page, async (route) => {
		const response = await route.fetch();
		const accepted = await response.json();
		// The flat list Superforms answers with, its `valid` pointed at an added `false`.
		const [root, form, ...values] = JSON.parse(accepted.data);
		const data = JSON.stringify([root, { ...form, valid: values.length + 2 }, ...values, false]);
		await route.fulfill({ response, json: { ...accepted, type: 'failure', status: 409, data } });
	});
	await page.getByRole('button', { name: 'Send' }).click();
	await arrived;
	await message(page).pressSequentially(' Typed later.');
	release();
	await expect(page.getByRole('button', { name: 'Send' })).toBeEnabled();
	await expect(message(page)).toHaveValue('Sent text. Typed later.');

	await page.reload();
	await restore(page).click();
	await expect(message(page)).toHaveValue('Sent text. Typed later.');
});

test('two tabs of one form each keep their work', async ({ page, context }) => {
	await openForm(page);
	const other = await context.newPage();
	await other.goto(PAGE);
	await other.waitForLoadState('networkidle');
	await message(page).fill('Work in the first tab.');
	await page.waitForTimeout(700);
	await message(other).fill('Work in the second tab.');
	await other.waitForTimeout(700);
	await page.close();
	await other.close();

	const next = await reopened(context);
	await restore(next).click();
	await expect(message(next)).toHaveValue('Work in the second tab.');
	await expect(next.getByRole('alert').or(next.getByRole('status')).filter({ hasText: 'Unsent draft' })).toContainText(
		'Work in the first tab.',
	);
});

test('restoring keeps what was typed since and shows the older text until the person chooses', async ({ page }) => {
	await openForm(page);
	await message(page).fill('Older text.');
	await page.waitForTimeout(700);
	await page.reload();
	await expect(page.getByText('Unsent draft')).toBeVisible();
	await message(page).fill('Newer text.');
	await restore(page).click();
	await expect(subject(page)).toHaveValue('Report');
	await expect(message(page)).toHaveValue('Newer text.');
	await expect(page.getByText('Older text.')).toBeVisible();
	await page.getByRole('button', { name: 'Replace them with my draft' }).click();
	await expect(message(page)).toHaveValue('Older text.');
	await expect(page.getByText('Unsent draft')).toBeHidden();
});

test('leaving asks first once the kept draft was erased under the open form', async ({ page }) => {
	await openForm(page);
	await page.evaluate(() => localStorage.clear());
	const asked = page.waitForEvent('dialog');
	await page.close({ runBeforeUnload: true });
	const dialog = await asked;
	expect(dialog.type()).toBe('beforeunload');
	await dialog.accept();
});

test('text typed before and after a sign-in in another tab stays with its own writer', async ({ page }) => {
	await openForm(page);
	await message(page).fill('Typed while signed out.');
	await page.route('**/draft/__data.json*', async (route) => {
		const response = await route.fetch();
		const answer = await response.json();
		for (const node of answer.nodes) {
			const [root] = node?.data ?? [];
			if (root?.session === undefined) continue;
			const at = node.data.length;
			const expiresAt = new Date(Date.now() + 86_400_000).toISOString();
			node.data.push(
				{ expiresAt: at + 1, user: at + 2 },
				expiresAt,
				{ id: at + 3, email: at + 4 },
				'ada',
				'ada@example.test',
			);
			root.session = at;
		}
		await route.fulfill({ response, json: answer });
	});
	await page.evaluate(() => {
		localStorage.setItem('v10r:auth-pending', String(Date.now()));
		window.dispatchEvent(new Event('focus'));
	});
	await expect(message(page)).toHaveValue('');
	await expect(page.getByText('Unsent draft')).toBeHidden();
	await message(page).fill('Typed by ada.');
	const drafts = await page.evaluate(() =>
		Object.entries({ ...localStorage }).filter(([key]) => key.startsWith('v10r:form-draft:')),
	);
	const of = (owner: string) => JSON.stringify(drafts.filter(([key]) => key.startsWith(`v10r:form-draft:${owner}:`)));
	expect(of('ada')).toContain('Typed by ada.');
	expect(of('ada')).not.toContain('Typed while signed out.');
	expect(of('anon')).toContain('Typed while signed out.');
	expect(of('anon')).not.toContain('Typed by ada.');
});
