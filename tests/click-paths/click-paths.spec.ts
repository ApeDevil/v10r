import { expect, test } from '@playwright/test';
import { FEATURES } from './features.ts';
import { WAYS } from './person.ts';
import { Stage } from './stage.ts';
import { clicksAllowed, overBudget } from './task.ts';

for (const feature of FEATURES) {
	for (const way of WAYS) {
		for (const { name, budget, walk } of feature.tasks) {
			test(`${feature.name}, ${way}: ${name}`, async ({ browser }) => {
				const stage = new Stage(browser, way);
				await walk(stage);
				const { clicks, fields, steps } = stage.counted;
				const keys = way === 'keyboard' ? `, ${steps} keys to get there` : '';
				console.log(`    ${clicks}/${clicksAllowed(budget, way)} clicks, ${fields}/${budget.fields} fields${keys}`);
				expect(overBudget(stage.counted, budget, way)).toEqual([]);
			});
		}
	}
}
