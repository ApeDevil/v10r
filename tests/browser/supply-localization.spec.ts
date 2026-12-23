import { expect, type Locator, type Page, test } from '@playwright/test';

const WORDS = {
	de: {
		adoption: 'vor dem Code aufgeführt',
		inspector: 'Was das Bild nicht sehen kann',
		open: 'Rechner öffnen',
		status: 'Ändern: Ruhezustand.',
		size: 'Code je Werkzeug (KB, komprimiert)',
		wrongNumber: 'Schreibe eine Zahl wie 4,3 oder einen Bereich wie 4-7, oder lass das Feld leer.',
		noAnswer: 'Keine Antwort',
		waits: '0,72',
		next: 'Nächster Schritt',
		transferred: '1 Datei übertragen, 21,3 KB, beobachtet',
		textView: 'Textansicht',
		openUnit: 'Budget sheet öffnen',
		activityBar: 'Aktivitätsleiste',
	},
	ru: {
		adoption: 'в списке до загрузки кода',
		inspector: 'Чего схема не видит',
		open: 'Открыть калькулятор',
		status: 'Изменить: приостановка.',
		size: 'Код одного инструмента (КБ, сжатый)',
		wrongNumber: 'Введите число, например 4,3, или диапазон, например 4-7, либо оставьте поле пустым.',
		noAnswer: 'Ответа нет',
		waits: '0,72',
		next: 'Следующий шаг',
		transferred: 'Передан 1 файл, 21,3 КБ, наблюдение',
		textView: 'Текст',
		openUnit: 'Открытие: Budget sheet',
		activityBar: 'Панель действий',
	},
} as const;
const ENGLISH = { adoption: 'listed before its code', inspector: 'What the picture cannot see' };
const LOCALES = ['de', 'ru'] as const;

function recordScripts(page: Page): string[] {
	const scripts: string[] = [];
	page.on('response', async (response) => {
		if (response.url().endsWith('.js')) scripts.push(await response.text().catch(() => ''));
	});
	return scripts;
}

const count = (scripts: string[], text: string) => scripts.filter((script) => script.includes(text)).length;
const overflow = (page: Page) =>
	page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

const clipped = (texts: Locator) =>
	texts.evaluateAll((elements) =>
		elements
			.filter((element) => element.scrollHeight > element.clientHeight || element.scrollWidth > element.clientWidth)
			.map((element) => element.textContent?.trim()),
	);

for (const locale of LOCALES) {
	const words = WORDS[locale];
	const other = WORDS[locale === 'de' ? 'ru' : 'de'];

	test(`${locale}: the calculator answers in the page language and fetches only its words`, async ({ page }) => {
		await page.setViewportSize({ width: 390, height: 844 });
		const scripts = recordScripts(page);
		await page.goto(`/${locale}/showcases/supply`);
		await page.waitForLoadState('networkidle');
		expect(count(scripts, words.adoption)).toBe(0);
		await page.getByRole('button', { name: words.open }).click();
		const calculator = page.locator('[data-loading-strategy-calculator]');
		await expect(calculator).toBeVisible();
		await expect.poll(() => count(scripts, words.adoption)).toBe(1);
		expect(count(scripts, other.adoption)).toBe(0);
		expect(count(scripts, ENGLISH.adoption)).toBe(0);
		expect(await calculator.evaluate((element) => element.closest('[lang]')?.getAttribute('lang'))).toBe(locale);
		await expect(calculator.getByRole('status')).toContainText(words.status);
		await expect(page.locator('[data-decision="code"]')).toContainText(words.waits);

		const size = page.getByLabel(words.size);
		await size.fill('4.3');
		await expect(size).toHaveAttribute('aria-invalid', 'true');
		await expect(size).toHaveAccessibleDescription(words.wrongNumber);
		await expect(calculator.getByRole('status')).toContainText(words.noAnswer);
		await size.fill('4,3-6,7');
		await expect(size).not.toHaveAttribute('aria-invalid', 'true');
		await expect(page.locator('[data-decision]')).toHaveCount(7);
		for (const summary of await calculator.locator('summary').all()) await summary.click();
		for (const width of [360, 1280]) {
			await page.setViewportSize({ width, height: 844 });
			expect(await clipped(calculator.locator('.toggle-group-item'))).toEqual([]);
			expect(await overflow(page)).toBeLessThanOrEqual(0);
		}
	});

	test(`${locale}: the inspector steps, counts and reads in the page language`, async ({ page }) => {
		await page.setViewportSize({ width: 360, height: 780 });
		const scripts = recordScripts(page);
		const errors: string[] = [];
		page.on('pageerror', (error) => errors.push(error.message));
		page.on('console', (message) => {
			if (message.type() === 'error' || /hydration/i.test(message.text())) errors.push(message.text());
		});
		await page.goto(`/${locale}/showcases/supply/inspector`);
		await page.waitForLoadState('networkidle');
		expect(count(scripts, words.inspector)).toBe(1);
		expect(count(scripts, other.inspector) + count(scripts, ENGLISH.inspector)).toBe(0);
		for (let step = 0; step < 3; step++) await page.getByRole('button', { name: words.next }).click();
		await expect(page.locator('[data-supply-step]')).toHaveAttribute('data-supply-step', 'F3');
		await expect(page.getByRole('status')).toContainText(words.transferred);
		expect(await overflow(page)).toBeLessThanOrEqual(0);
		expect(await clipped(page.locator('[data-evidence] dt'))).toEqual([]);
		await page.getByRole('radio', { name: words.textView, exact: true }).click();
		await expect(page.locator('[data-supply-text-view]')).toBeVisible();
		expect(await overflow(page)).toBeLessThanOrEqual(0);
		expect(errors).toEqual([]);
	});

	test(`${locale}: the Desk fetches the inspector words on request, and a failed fetch can be repeated`, async ({
		browser,
	}) => {
		const context = await browser.newContext({ serviceWorkers: 'block' });
		const page = await context.newPage();
		const scripts = recordScripts(page);
		await page.goto(`/${locale}/showcases/supply/desk/adaptive`);
		await page.waitForLoadState('networkidle');
		for (const text of [words.inspector, words.adoption, ENGLISH.inspector]) expect(count(scripts, text)).toBe(0);

		const isWords = async (url: string) => (await (await context.request.get(url)).text()).includes(words.inspector);
		await page.route('**/_app/immutable/chunks/*.js', async (route) =>
			(await isWords(route.request().url())) ? route.abort() : route.continue(),
		);
		await page.getByRole('button', { name: 'Show supply inspector' }).click();
		const alert = page.getByRole('alert').filter({ hasText: locale === 'de' ? 'Supply Inspector' : 'Инспектор' });
		await expect(alert).toBeVisible();
		await page.unroute('**/_app/immutable/chunks/*.js');
		await alert.locator('xpath=following-sibling::button').click();
		await expect(page.locator('[data-supply-step]')).toBeVisible();
		await expect(alert).toHaveCount(0);
		await page
			.getByRole('toolbar', { name: words.activityBar })
			.getByRole('button', { name: 'Budget sheet', exact: true })
			.click();
		await expect(page.locator('[data-supply-stepper]')).toContainText(words.openUnit);
		await context.close();
	});
}
