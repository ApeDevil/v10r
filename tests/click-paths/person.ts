import { expect, type Locator, type Page } from '@playwright/test';
import { namelessControls } from './nameless-controls.ts';

export const WAYS = ['desktop', 'phone', 'keyboard'] as const;
export type Way = (typeof WAYS)[number];

type Pressable = 'button' | 'link' | 'radio' | 'menuitem' | 'option' | 'tab';

export interface Effort {
	clicks: number;
	/** Text fields gone to before typing. */
	fields: number;
	/** Keys that only moved the focus. */
	steps: number;
}

/** SvelteKit adds it once the page has started; most controls lose a press before that; `time-to-usable.spec.ts` makes one. */
export const STARTED = '#svelte-announcer';
const FARTHEST_CONTROL = 300;

const holdsFocus = (control: Locator) => control.evaluate((element) => element === document.activeElement);
/** A list under a search field keeps the focus in the field and only marks its options. */
const isMarked = (option: Locator) => option.evaluate((element) => element.ariaSelected === 'true');
const groupHoldsFocus = (choice: Locator) =>
	choice.evaluate((element) => !!element.closest('[role=radiogroup]')?.contains(document.activeElement));

/** Uses the page through what it shows and names, with one way of input, and counts the effort. */
export class Person {
	effort: Effort = { clicks: 0, fields: 0, steps: 0 };

	constructor(
		readonly page: Page,
		readonly way: Way,
	) {}

	async visit(path: string): Promise<void> {
		await this.page.goto(path);
		await this.page.locator(STARTED).waitFor({ state: 'attached' });
	}

	async press(role: Pressable, name: string | RegExp): Promise<void> {
		const control = await this.#find(this.page.getByRole(role, { name, exact: true }));
		await expect(control).toBeEnabled();
		this.effort.clicks++;
		if (this.way === 'desktop') return control.click();
		if (this.way === 'phone') return control.tap();
		if (role === 'radio') await this.#stepToChoice(control);
		else if (role === 'option') await this.#stepUntil(() => isMarked(control), 'ArrowDown', control);
		else await this.#stepTo(control);
		if (role === 'radio' && (await control.isChecked())) return;
		await this.page.keyboard.press(role === 'radio' ? 'Space' : 'Enter');
	}

	async write(field: string | RegExp, words: string): Promise<void> {
		const named = { name: field, exact: true };
		const box = await this.#find(this.page.getByRole('textbox', named).or(this.page.getByRole('combobox', named)));
		if (!(await holdsFocus(box))) {
			this.effort.fields++;
			if (this.way === 'desktop') await box.click();
			else if (this.way === 'phone') await box.tap();
			else await this.#stepTo(box);
		}
		await this.page.keyboard.type(words);
		await expect(box).toHaveValue(words);
	}

	async reads(words: string | RegExp): Promise<void> {
		await expect(this.page.getByText(words).filter({ visible: true }).first()).toBeVisible();
		await this.expectNamedControls();
	}

	async expectNamedControls(): Promise<void> {
		expect(await namelessControls(this.page), `controls without a name on ${this.page.url()}`).toEqual([]);
	}

	async #find(control: Locator): Promise<Locator> {
		await expect(control).toBeVisible();
		await this.expectNamedControls();
		return control;
	}

	async #step(key: string): Promise<void> {
		this.effort.steps++;
		await this.page.keyboard.press(key);
	}

	async #stepUntil(isReached: () => Promise<boolean>, key: string, goal: Locator): Promise<void> {
		for (let steps = 0; steps < FARTHEST_CONTROL; steps++) {
			if (await isReached()) return;
			await this.#step(key);
		}
		throw new Error(`The keyboard does not reach ${goal} with ${FARTHEST_CONTROL} times ${key}`);
	}

	#stepTo(control: Locator): Promise<void> {
		return this.#stepUntil(() => holdsFocus(control), 'Tab', control);
	}

	async #stepToChoice(choice: Locator): Promise<void> {
		await this.#stepUntil(() => groupHoldsFocus(choice), 'Tab', choice);
		await this.#stepUntil(() => holdsFocus(choice), 'ArrowDown', choice);
	}
}
