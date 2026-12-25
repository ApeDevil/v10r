import type { ModeledDayName } from '../daily-workload.ts';

export type MonthName = 'normal' | 'crawler-heavy' | 'burst';

export interface MonthDays {
	day: ModeledDayName;
	count: number;
	visitorMultiple: number;
}

export interface MonthFixture {
	name: MonthName;
	description: string;
	days: readonly MonthDays[];
}

export const MONTH_FIXTURES: readonly MonthFixture[] = [
	{
		name: 'normal',
		description: '20 quiet days and 10 ordinary ones',
		days: [
			{ day: 'quiet', count: 20, visitorMultiple: 1 },
			{ day: 'ordinary', count: 10, visitorMultiple: 1 },
		],
	},
	{
		name: 'crawler-heavy',
		description: 'a normal month in which 10 days carry a crawler wave',
		days: [
			{ day: 'quiet', count: 15, visitorMultiple: 1 },
			{ day: 'ordinary', count: 5, visitorMultiple: 1 },
			{ day: 'crawler-wave', count: 10, visitorMultiple: 1 },
		],
	},
	{
		name: 'burst',
		description: 'a normal month with one day at 20 times the ordinary visitors and one at 10 times',
		days: [
			{ day: 'quiet', count: 20, visitorMultiple: 1 },
			{ day: 'ordinary', count: 8, visitorMultiple: 1 },
			{ day: 'ordinary', count: 1, visitorMultiple: 20 },
			{ day: 'ordinary', count: 1, visitorMultiple: 10 },
		],
	},
];
