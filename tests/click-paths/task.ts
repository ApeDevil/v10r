import type { Effort, Way } from './person.ts';
import type { Stage } from './stage.ts';

export interface ClickBudget {
	clicks: number;
	fields: number;
	/** Where a phone needs more, because its menu is closed. */
	clicksOnPhone?: number;
}

export interface Task {
	name: string;
	budget: ClickBudget;
	walk(stage: Stage): Promise<void>;
}

/** What someone wants on their first visit: press `opens` once, see `opening` while it is not ready, then write into `ready`. */
export interface FirstUse {
	path(stage: Stage): string;
	opens: string | RegExp;
	opening: string;
	ready: string;
}

export interface WalkedFeature {
	name: string;
	firstUse: FirstUse;
	tasks: readonly Task[];
}

export const clicksAllowed = ({ clicks, clicksOnPhone = clicks }: ClickBudget, way: Way): number =>
	way === 'phone' ? clicksOnPhone : clicks;

/** What went over the budget, in words; empty when the task stayed within it. */
export function overBudget({ clicks, fields }: Effort, budget: ClickBudget, way: Way): string[] {
	const over: string[] = [];
	const allowed = clicksAllowed(budget, way);
	if (clicks > allowed) over.push(`${clicks} clicks, ${allowed} allowed`);
	if (fields > budget.fields) over.push(`${fields} fields to go to, ${budget.fields} allowed`);
	return over;
}
