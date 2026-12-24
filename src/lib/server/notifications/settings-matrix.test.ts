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
	it('every stored toggle is offered by the form, and the form offers no other', () => {
		expect(formToggles.sort()).toEqual(storedToggles.sort());
	});

	it.each(formToggles)('%s switches exactly its own channel for its own type', (toggle) => {
		const { channel, type } = cell(toggle);
		const forced = type === 'security' ? ['email'] : [];
		expect(channelsForSettings(allOff, type)).toEqual(forced);
		expect(channelsForSettings({ ...allOff, [toggle]: true }, type).sort()).toEqual(
			[...new Set([...forced, channel])].sort(),
		);
	});
});
