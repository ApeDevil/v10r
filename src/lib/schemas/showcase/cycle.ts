import * as v from 'valibot';
import { singleLine, textBlock, unixLineBreaks } from '../text-rules.ts';

export const cycleSchema = v.object({
	label: v.pipe(
		v.string(),
		v.trim(),
		v.nonEmpty('Label is required'),
		v.maxLength(100, 'Max 100 characters'),
		singleLine(),
	),
	description: v.optional(
		v.pipe(v.string(), unixLineBreaks(), v.trim(), v.maxLength(500, 'Max 500 characters'), textBlock()),
		'',
	),
	simulateError: v.optional(v.picklist(['validation', 'domain', 'db'], 'Unknown stage')),
});

export type CycleInput = v.InferInput<typeof cycleSchema>;
