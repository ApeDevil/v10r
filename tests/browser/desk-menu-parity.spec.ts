import { type Browser, type BrowserContextOptions, expect, type Page, test } from '@playwright/test';

const DESKTOP: BrowserContextOptions = { viewport: { width: 1400, height: 900 } };
const PHONE: BrowserContextOptions = {
	viewport: { width: 390, height: 844 },
	userAgent:
		'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
	hasTouch: true,
	isMobile: true,
};

interface CommandGroup {
	label: string;
	commands: { label: string; disabled: boolean }[];
}

async function openDesk(browser: Browser, options: BrowserContextOptions): Promise<Page> {
	const page = await (await browser.newContext(options)).newPage();
	await page.goto('/showcases/desk');
	await expect(page.getByTestId('guest-notes').filter({ visible: true }).first()).toBeVisible();
	return page;
}

async function desktopCommands(page: Page): Promise<CommandGroup[]> {
	await page
		.locator('.dock-leaf', { has: page.getByTestId('guest-notes') })
		.getByRole('button', { name: 'Panel commands' })
		.click();
	const groups = page.locator('[data-dropdown-menu-sub-trigger]');
	await expect(groups.first()).toBeVisible();
	const read: CommandGroup[] = [];
	for (const group of await groups.all()) {
		await group.hover();
		await expect(group).toHaveAttribute('aria-expanded', 'true');
		const submenu = page.locator(`[id="${await group.getAttribute('aria-controls')}"]`);
		await expect(submenu).toBeVisible();
		read.push({
			label: (await group.innerText()).trim(),
			commands: await submenu.locator('[role^="menuitem"]').evaluateAll((rows) =>
				rows.map((row) => ({
					label:
						row.querySelector('span:not([class*="i-lucide"], .dock-leaf-menu-shortcut)')?.textContent?.trim() ?? '',
					disabled: row.hasAttribute('data-disabled'),
				})),
			),
		});
	}
	return read;
}

async function phoneCommands(page: Page): Promise<CommandGroup[]> {
	await page.getByRole('button', { name: 'Panel commands' }).tap();
	const sections = page.locator('.commands-sheet .menu-section');
	await expect(sections.first()).toBeVisible();
	return sections.evaluateAll((found) =>
		found.map((section) => ({
			label: section.querySelector('h3')?.textContent?.trim() ?? '',
			commands: [...section.querySelectorAll<HTMLButtonElement>('button.command-row')].map((row) => ({
				label: row.querySelector('.command-label')?.textContent?.trim() ?? '',
				disabled: row.disabled,
			})),
		})),
	);
}

test('a panel offers the same commands on a phone as on a desktop, except the View menu', async ({ browser }) => {
	const desktop = await openDesk(browser, DESKTOP);
	await desktop.getByRole('button', { name: 'Reject all' }).click();
	const onDesktop = await desktopCommands(desktop);
	const phone = await openDesk(browser, { ...PHONE, storageState: await desktop.context().storageState() });
	const onPhone = await phoneCommands(phone);

	expect(onPhone.map((group) => group.label)).toEqual(['Panel']);
	expect(onPhone[0]?.commands).not.toEqual([]);
	expect(onDesktop.at(-1)?.label).toBe('View');
	expect(onPhone).toEqual(onDesktop.slice(0, -1));

	await desktop.context().close();
	await phone.context().close();
});
