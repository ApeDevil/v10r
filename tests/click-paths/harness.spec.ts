import { expect, test } from '@playwright/test';
import { Person, WAYS } from './person.ts';
import { overBudget } from './task.ts';

const FORM = `
	<form onsubmit="event.preventDefault(); result.textContent = words.value + ' ' + new FormData(this).get('stars')">
		<label>Words <input id="words"></label>
		<div role="radiogroup" aria-label="Stars">
			<label><input type="radio" name="stars" value="1">One</label>
			<label><input type="radio" name="stars" value="2">Two</label>
		</div>
		<button>Send</button>
	</form>
	<p id="result"></p>`;

test.describe('the click paths notice', () => {
	test.use({ hasTouch: true });

	for (const way of WAYS) {
		test(`every click and field, ${way}`, async ({ page }) => {
			await page.setContent(FORM);
			const person = new Person(page, way);
			await person.write('Words', 'Hello');
			await person.press('radio', 'Two');
			await person.press('button', 'Send');
			await person.reads('Hello 2');
			expect(person.effort).toMatchObject({ clicks: 2, fields: 1 });
			expect(person.effort.steps > 0).toBe(way === 'keyboard');
		});
	}

	test('a path that got longer than its budget', () => {
		const effort = { clicks: 3, fields: 1, steps: 0 };
		expect(overBudget(effort, { clicks: 3, fields: 1 }, 'desktop')).toEqual([]);
		expect(overBudget(effort, { clicks: 2, fields: 0 }, 'desktop')).toHaveLength(2);
		expect(overBudget(effort, { clicks: 2, clicksOnPhone: 3, fields: 1 }, 'phone')).toEqual([]);
		expect(overBudget(effort, { clicks: 2, clicksOnPhone: 3, fields: 1 }, 'keyboard')).toHaveLength(1);
	});

	for (const [what, control] of [
		['a button', '<button><svg width="16" height="16"></svg></button>'],
		['a link', '<a href="/somewhere"><img src="data:," width="16" height="16"></a>'],
		['a field', '<textarea></textarea>'],
		['a choice', '<input type="radio">'],
	]) {
		test(`${what} without a name`, async ({ page }) => {
			await page.setContent(`<button>Named</button>${control}`);
			await expect(new Person(page, 'desktop').press('button', 'Named')).rejects.toThrow('controls without a name');
		});
	}

	test('a control the keyboard cannot reach', async ({ page }) => {
		await page.setContent('<button>Before</button><button tabindex="-1">Send</button>');
		await expect(new Person(page, 'keyboard').press('button', 'Send')).rejects.toThrow('does not reach');
	});
});
