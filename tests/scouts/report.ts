import { z } from 'zod';

const screen = z.string().describe('The page or dialog it happened on');

/** The same questions for every role and every feature. */
export const SCOUT_REPORT = z.object({
	tried: z
		.array(
			z.object({
				what: z.string().describe('What did you try?'),
				worked: z.enum(['yes', 'partly', 'no']),
				clicks: z.number().int().min(0).describe('In how many clicks?'),
				screen,
			}),
		)
		.min(1),
	hesitated: z
		.array(z.object({ where: z.string(), why: z.string(), screen }))
		.describe('Where did you hesitate? Empty when nowhere.'),
	missed: z
		.array(z.object({ what: z.string(), screen }))
		.describe('What did you expect that was missing? Empty when nothing.'),
});

export type ScoutReport = z.infer<typeof SCOUT_REPORT>;
