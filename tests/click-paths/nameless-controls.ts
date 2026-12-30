import type { Page } from '@playwright/test';

const CONTROL =
	/^\s*- (?:button|link|textbox|searchbox|checkbox|radio|switch|combobox|slider|spinbutton|tab|menuitem)\b/;
const NAMED = /^\s*- \w+ "/;

/** The controls of the page that say nothing to anyone, as the lines of its accessibility tree. */
export async function namelessControls(page: Page): Promise<string[]> {
	const tree = (await page.locator('body').ariaSnapshot()).split('\n');
	return tree.filter((line) => CONTROL.test(line) && !NAMED.test(line)).map((line) => line.trim());
}
