import { expect, type Page, test } from '@playwright/test';

async function openCodeField(page: Page) {
	await page.goto('/showcases/forms/auth', { waitUntil: 'load' });
	const section = page.locator('#auth-cipher');
	const field = section.getByRole('textbox');
	const boxes = section.locator('.boxes span');
	await expect(async () => {
		await field.fill('');
		await field.pressSequentially('1');
		await expect(boxes.first()).toHaveText('1', { timeout: 500 });
	}).toPass();
	await field.press('Backspace');
	return { section, field, boxes };
}

const paste = (page: Page, text: string) =>
	page.evaluate((pasted) => {
		const clipboardData = new DataTransfer();
		clipboardData.setData('text/plain', pasted);
		const event = new ClipboardEvent('paste', { clipboardData, bubbles: true, cancelable: true });
		if (document.activeElement?.dispatchEvent(event)) document.execCommand('insertText', false, pasted);
	}, text);

test('shows each typed digit in its own box and drops everything else', async ({ page }) => {
	const { section, field, boxes } = await openCodeField(page);
	await field.pressSequentially('1a2 3');
	await expect(boxes).toHaveText(['1', '2', '3', '', '', '']);
	await expect(section.getByRole('button', { name: 'Verify' })).toBeDisabled();
	await field.pressSequentially('4567');
	await expect(boxes).toHaveText(['1', '2', '3', '4', '5', '6']);
	await expect(section.getByRole('button', { name: 'Verify' })).toBeEnabled();
	await field.press('Backspace');
	await expect(boxes).toHaveText(['1', '2', '3', '4', '5', '']);
});

test('takes a whole code at once, inserted by autofill or pasted over an old one', async ({ page }) => {
	const { field, boxes } = await openCodeField(page);
	await page.keyboard.insertText('123456');
	await expect(boxes).toHaveText(['1', '2', '3', '4', '5', '6']);
	await field.press('End');
	await paste(page, ' 654 321 ');
	await expect(boxes).toHaveText(['6', '5', '4', '3', '2', '1']);
});

test('corrects the digit whose box is clicked, then the next one', async ({ page }) => {
	const { field, boxes } = await openCodeField(page);
	await field.pressSequentially('123456');
	const size = await field.boundingBox();
	if (!size) throw new Error('the code field is not drawn');
	await field.click({ position: { x: size.width * 0.25, y: size.height / 2 } });
	await page.keyboard.type('98');
	await expect(boxes).toHaveText(['1', '9', '8', '4', '5', '6']);
});
