import * as v from 'valibot';
import { locales } from '#lib/paraglide/runtime.js';
import { singleLine } from '../text-rules.ts';

function isTimeZone(name: string): boolean {
	try {
		new Intl.DateTimeFormat('en', { timeZone: name });
		return true;
	} catch {
		return false;
	}
}

export const userSettingsSchema = v.object({
	displayName: v.pipe(
		v.string(),
		v.trim(),
		v.nonEmpty('Display name is required'),
		v.maxLength(50, 'Max 50 characters'),
		singleLine(),
	),
	theme: v.picklist(['light', 'dark', 'system'], 'Select a theme'),
	displayDensity: v.picklist(['compact', 'comfortable', 'spacious'], 'Select a density'),
	locale: v.picklist(locales, 'Select a language'),
	timezone: v.pipe(
		v.string(),
		v.trim(),
		v.nonEmpty('Timezone is required'),
		v.maxLength(64, 'Select a timezone'),
		v.check(isTimeZone, 'Select a timezone'),
	),
	dateFormat: v.picklist(['relative', 'absolute', 'iso'], 'Select a date format'),
	sidebarWidth: v.optional(v.pipe(v.number(), v.integer(), v.minValue(160), v.maxValue(320)), 240),
	reduceMotion: v.optional(v.boolean(), false),
});
