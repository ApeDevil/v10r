import { getTableColumns } from 'drizzle-orm';
import * as v from 'valibot';
import { describe, expect, it } from 'vitest';
import { notificationSettingsSchema } from '#lib/schemas/app/notification-settings.ts';
import { notificationSettings } from '#lib/server/db/schema/notifications/notification-settings.ts';
import type { NotificationType } from '#lib/types/db-enums.ts';
import { channelsForSettings } from './router';

const allOff = v.parse(notificationSettingsSchema, {});
const formToggles = Object.keys(allOff).filter((key) => typeof allOff[key as keyof typeof allOff] === 'boolean');
const storedToggles = Object.entries(getTableColumns(notificationSettings))
	.filter(([, column]) => column.dataType === 'boolean')
	.map(([key]) => key);

function cell(toggle: string) {
	const [, channel, type] = /^([a-z]+)([A-Z]\w+)$/.exec(toggle) ?? [];
	return { channel, type: type.toLowerCase() as NotificationType };
}

describe('settings matrix: form, stored row and router describe the same cells', () => {
	it('the form offers every stored toggle but security, and no other', () => {
		expect(formToggles.sort()).toEqual(storedToggles.filter((toggle) => !toggle.endsWith('Security')).sort());
	});

	it.each(formToggles)('%s switches exactly its own channel for its own type', (toggle) => {
		const { channel, type } = cell(toggle);
		expect(channelsForSettings(allOff, type)).toEqual([]);
		expect(channelsForSettings({ ...allOff, [toggle]: true }, type)).toEqual([channel]);
	});
});
