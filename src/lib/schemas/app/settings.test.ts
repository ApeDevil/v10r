import { superValidate } from 'sveltekit-superforms';
import { valibot } from 'sveltekit-superforms/adapters';
import { describe, expect, it } from 'vitest';
import { userSettingsSchema } from './settings.ts';

function settingsPost(fields: Record<string, string>) {
	const body = new FormData();
	for (const [name, value] of Object.entries(fields)) body.append(name, value);
	return new Request('http://localhost/account/settings', { method: 'POST', body });
}

const submitted = {
	displayName: 'ApeDevil',
	theme: 'light',
	displayDensity: 'comfortable',
	sidebarWidth: '280',
	locale: 'en',
	timezone: 'UTC',
	dateFormat: 'relative',
	reduceMotion: '',
};

describe('userSettingsSchema', () => {
	it('parses the settings form as the browser posts it', async () => {
		const form = await superValidate(settingsPost(submitted), valibot(userSettingsSchema));

		expect(form.valid).toBe(true);
		expect(form.data).toMatchObject({ displayName: 'ApeDevil', sidebarWidth: 280, reduceMotion: false });
	});

	it('refuses a sidebar width off the slider range', async () => {
		const form = await superValidate(settingsPost({ ...submitted, sidebarWidth: '400' }), valibot(userSettingsSchema));

		expect(form.valid).toBe(false);
		expect(form.errors.sidebarWidth).toBeDefined();
	});
});
