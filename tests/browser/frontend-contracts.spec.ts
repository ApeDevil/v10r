import { expect, type Page, test } from '@playwright/test';

/**
 * Stage 8D frontend contracts, driven as a person would: the overlay contract (Escape peels one
 * layer, focus returns to the trigger, a dialog over the mobile drawer returns to the drawer),
 * the selection authority (count, mixed header state, details in step), the sortable header,
 * section navigation and a server-refused form with accessible errors.
 * `docs/blueprint/state.md` ("Overlays", "State conventions"), `docs/blueprint/forms.md`.
 */

const SHOTS = process.env.FRONTEND_SHOTS_DIR;
const CONSENT_NECESSARY_ONLY = 'Reject all';
/** Navigate and wait until the page is hydrated (the dev server compiles a route on first load). */
async function open(page: Page, path: string) {
	await page.goto(path);
	await page.waitForLoadState('networkidle');
	// The consent banner is a non-modal dialog over the bottom corner, where the mobile menu
	// button sits: a person answers it first, so these specs do too.
	const consent = page.getByRole('dialog', { name: 'Cookie preferences' });
	if (await consent.isVisible()) await consent.getByRole('button', { name: CONSENT_NECESSARY_ONLY }).click();
}

async function shot(page: Page, name: string) {
	if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: false });
}

test.describe('overlays', () => {
	test('Escape closes an app-level dialog and focus returns to its trigger', async ({ page }) => {
		await open(page, '/showcases/shell/modals');
		const trigger = page.getByRole('button', { name: 'Show Shortcuts Help' });
		await trigger.click();
		const dialog = page.getByRole('dialog', { name: 'Keyboard Shortcuts' });
		await expect(dialog).toBeVisible();
		await shot(page, 'overlay-shortcuts-open');
		await page.keyboard.press('Escape');
		await expect(dialog).toHaveCount(0);
		await expect(trigger).toBeFocused();
	});

	test('the mobile drawer yields to a dialog opened from it, and focus comes home', async ({ page }) => {
		await page.setViewportSize({ width: 390, height: 844 });
		await open(page, '/showcases/shell/modals');
		const menu = page.getByRole('button', { name: 'Open menu', exact: true });
		await menu.click();
		const drawer = page.getByRole('dialog', { name: 'Main navigation' });
		await expect(drawer).toBeVisible();
		await drawer.getByRole('button', { name: /^Search/ }).click();
		// One scrim at a time: the drawer closes when a foreign layer opens above it.
		const search = page.getByRole('dialog').filter({ has: page.getByRole('combobox') });
		await expect(search).toBeVisible();
		await expect(drawer).toHaveCount(0);
		await shot(page, 'overlay-mobile-search-from-drawer');
		await page.keyboard.press('Escape');
		await expect(search).toHaveCount(0);
		await expect(menu).toBeFocused();
	});
});

test.describe('selection and sorting', () => {
	test('the selection count, the mixed header and the rows stay in step', async ({ page }) => {
		await open(page, '/showcases/ui/tables#tbl-specimen');
		const section = page.locator('#tbl-specimen');
		const rows = section.locator('tbody tr');
		const header = section.getByRole('checkbox', { name: 'Select all' });
		// The visual box covers a visually hidden native input: toggle it as assistive tech would.
		await rows.nth(0).getByRole('checkbox').dispatchEvent('click');
		await rows.nth(2).getByRole('checkbox').dispatchEvent('click');
		await expect(section.getByText('2 selected')).toBeVisible();
		await expect(header).toHaveJSProperty('indeterminate', true);
		await expect(rows.nth(0)).toHaveClass(/row-selected/);
		await expect(rows.nth(1)).not.toHaveClass(/row-selected/);
		await shot(page, 'selection-mixed');
		// The header clears a touched scope, then selects all of it.
		await header.dispatchEvent('click');
		await expect(section.getByText(/selected$/)).toHaveCount(0);
		await header.dispatchEvent('click');
		const count = await rows.count();
		await expect(section.getByText(`${count} selected`)).toBeVisible();
		await expect(header).toHaveJSProperty('indeterminate', false);
	});

	test('a sortable header announces its direction', async ({ page }) => {
		await open(page, '/showcases/ui/tables');
		const header = page.locator('th[aria-sort]').first();
		const before = await header.getAttribute('aria-sort');
		await header.getByRole('button').click();
		await expect(header).not.toHaveAttribute('aria-sort', before ?? '');
		await header.getByRole('button').click();
		const after = await header.getAttribute('aria-sort');
		expect(['ascending', 'descending']).toContain(after);
	});
});

test.describe('navigation', () => {
	test('section tabs mark the current section, on desktop and on mobile', async ({ page }) => {
		for (const width of [1440, 390]) {
			await page.setViewportSize({ width, height: 900 });
			await open(page, '/showcases/ui/tables');
			const current = page.locator('[role="tab"][aria-selected="true"]');
			await expect(current).toHaveCount(1);
			await expect(current).toHaveAttribute('href', /\/showcases\/ui\/tables$/);
			await shot(page, `nav-section-tabs-${width}`);
		}
	});
});

test.describe('forms', () => {
	test('a server refusal shows on its field, announced and linked to the input', async ({ page }) => {
		await open(page, '/showcases/forms/validation/server');
		await page.getByLabel(/^Email/).fill('taken@test.com');
		await page.getByLabel(/^Invite Code/).fill('VALID123');
		await page.getByRole('button', { name: /join/i }).click();
		const email = page.getByLabel(/^Email/);
		await expect(email).toHaveAttribute('aria-invalid', 'true');
		const describedBy = (await email.getAttribute('aria-describedby')) ?? '';
		const messages = await Promise.all(
			describedBy
				.split(/\s+/)
				.filter(Boolean)
				.map((id) => page.locator(`[id="${id}"]`).textContent()),
		);
		expect(messages.join(' ')).toMatch(/taken|already|registered|use/i);
		await shot(page, 'form-server-refusal');
	});
});
