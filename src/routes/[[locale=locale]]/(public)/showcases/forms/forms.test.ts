import type { Component } from 'svelte';
import { render } from 'svelte/server';
import { describe, expect, it, vi } from 'vitest';
import * as contactRoute from './basics/contact/+page.server';
import ContactPage from './basics/contact/+page.svelte';
import * as settingsRoute from './basics/settings/+page.server';
import SettingsPage from './basics/settings/+page.svelte';
import * as dependentRoute from './patterns/dependent/+page.server';
import DependentPage from './patterns/dependent/+page.svelte';
import * as wizardRoute from './patterns/wizard/+page.server';
import WizardPage from './patterns/wizard/+page.svelte';
import * as asyncRoute from './validation/async/+page.server';

vi.mock('$app/state', () => ({
	page: { data: {}, form: null, status: 200, url: new URL('http://localhost/') },
	navigating: {},
	updated: { current: false },
}));

type Fields = Record<string, string>;
interface FormResult {
	status?: number;
	data?: { form: PostedForm };
	form?: PostedForm;
}
interface PostedForm {
	valid: boolean;
	errors: Record<string, string[]>;
	message?: string;
}

async function post(route: { actions: object }, fields: Fields): Promise<PostedForm & { status: number }> {
	const request = new Request('http://localhost/', { method: 'POST', body: new URLSearchParams(fields) });
	const action = (route.actions as { default: (event: { request: Request }) => Promise<FormResult> }).default;
	const result = await action({ request });
	const form = result.data?.form ?? result.form;
	if (!form) throw new Error('the action returned no form');
	return { ...form, status: result.status ?? 200 };
}

async function page(component: unknown, route: { load: unknown }, errors: Record<string, string[]> = {}) {
	const data = (await (route.load as () => Promise<{ form: object }>)()) as { form: object };
	return render(component as Component<{ data: unknown }>, {
		props: { data: { ...data, form: { ...data.form, errors } } },
	}).body;
}

const ids = (html: string) => new Set([...html.matchAll(/\sid="([^"]+)"/g)].map((match) => match[1]));
const references = (html: string, attribute: string) =>
	[...html.matchAll(new RegExp(`\\s${attribute}="([^"]+)"`, 'g'))].flatMap((match) => match[1].split(' '));

describe('form fields reach the control they describe', () => {
	it.each([
		['contact', ContactPage, contactRoute, { message: ['Too short'] }],
		['settings', SettingsPage, settingsRoute, { timezone: ['Select a timezone'], website: ['Not a URL'] }],
		['dependent fields', DependentPage, dependentRoute, { state: ['Select a state'] }],
		['wizard', WizardPage, wizardRoute, { email: ['Invalid email address'] }],
	])('%s: every label, name and description points at an element', async (_name, component, route, errors) => {
		const html = await page(component, route, errors);
		const present = ids(html);
		for (const attribute of ['for', 'aria-labelledby', 'aria-describedby']) {
			expect(references(html, attribute).filter((id) => !present.has(id))).toEqual([]);
		}
	});

	it('a select in a field is named by the label and its value, and described by the error', async () => {
		const html = await page(SettingsPage, settingsRoute, { timezone: ['Select a timezone'] });
		const trigger = [...html.matchAll(/<button[^>]*select-trigger[^>]*>/g)][0][0];
		const [label, value] = references(trigger, 'aria-labelledby');
		expect(html).toMatch(new RegExp(`<label id="${label}"[^>]*>\\s*Timezone`));
		expect(html).toMatch(new RegExp(`id="${value}"[^>]*>\\s*UTC`));
		const [error] = references(trigger, 'aria-describedby');
		expect(html).toMatch(new RegExp(`id="${error}"[^>]*role="alert"[^>]*>\\s*Select a timezone`));
	});

	it('an error adds to the description of a field instead of replacing it', async () => {
		const html = await page(SettingsPage, settingsRoute, { website: ['Not a URL'] });
		const input = html.match(/<input[^>]*name="website"[^>]*>/)?.[0] ?? '';
		expect(references(input, 'aria-describedby')).toHaveLength(2);
	});
});

describe('the server decides what the browser only suggests', () => {
	const address = { firstName: 'Ada', lastName: 'Lovelace', email: 'ada@example.org' };
	const complete = { ...address, street: '1 Main St', city: 'Austin', state: 'TX', zip: '73301', plan: 'pro' };

	it('a wizard post is checked as a whole, whatever step the browser claims to have passed', async () => {
		expect(await post(wizardRoute, { ...complete, terms: 'true' })).toMatchObject({ valid: true, status: 200 });
		const skipped = await post(wizardRoute, { ...address, plan: 'pro', terms: 'true' });
		expect(skipped.status).toBe(400);
		expect(Object.keys(skipped.errors)).toEqual(expect.arrayContaining(['street', 'city', 'zip']));
		expect((await post(wizardRoute, { ...complete, terms: 'false' })).errors).toHaveProperty('terms');
	});

	it('a dependent value must belong to its parent', async () => {
		const munich = { country: 'DE', state: 'BY', city: 'Munich' };
		expect(await post(dependentRoute, munich)).toMatchObject({ valid: true, status: 200 });
		expect(await post(dependentRoute, { ...munich, country: 'US' })).toMatchObject({
			status: 400,
			errors: { state: [expect.any(String)] },
		});
		expect(await post(dependentRoute, { ...munich, state: 'HH' })).toMatchObject({
			status: 400,
			errors: { city: [expect.any(String)] },
		});
		expect((await post(dependentRoute, { ...munich, state: 'constructor' })).status).toBe(400);
	});

	it('a taken username is refused on submit even when the availability hint never ran', async () => {
		const email = 'ada@example.org';
		expect(await post(asyncRoute, { username: 'ada-l', email })).toMatchObject({ valid: true, status: 200 });
		expect(await post(asyncRoute, { username: 'admin', email })).toMatchObject({
			status: 400,
			errors: { username: [expect.any(String)] },
		});
	});

	it('an invalid post answers with the submitted values and one error per bad field', async () => {
		const result = await post(contactRoute, { name: 'Ada', email: 'nope', subject: '', message: 'short' });
		expect(result).toMatchObject({ status: 400, data: { name: 'Ada', email: 'nope' } });
		expect(Object.keys(result.errors).sort()).toEqual(['email', 'message', 'subject']);
	});
});
