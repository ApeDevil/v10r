import { type Browser, type BrowserContextOptions, devices, type Locator, type Page } from '@playwright/test';
import type { Resident } from '../../scripts/local-world/residents.ts';
import { SITE_ORIGIN } from '../../scripts/local-world/world-places.ts';
import { CONSENT_COOKIE } from '../../src/lib/analytics/consent-cookie.ts';
import type { ScoutReport } from './report.ts';
import type { Equipment, ScoutRole } from './role.ts';
import { changeOf, partOf, readable } from './screen-text.ts';

export const STEPS_ALLOWED = 25;
const ACTION_DEADLINE_MS = 5000;
const QUIET_MS = 400;
const LONGEST_WAIT_MS = 8000;
const STARTED = '#svelte-announcer';
/** Pages served as files show an account only in a browser that a signed-in page has told about it. */
const SIGNED_IN_PAGE = '/account/overview';
const IN_FRONT = '[aria-modal="true"], dialog:modal';
const OPEN_LIST = '[role=menu], [role=listbox]';
const LONGEST_MESSAGE = 200;

const { defaultBrowserType: _, ...PHONE } = devices['Pixel 7'];
const { userAgent } = devices['Desktop Chrome'];
const SCREEN: Record<Equipment, BrowserContextOptions> = {
	desktop: { viewport: { width: 1440, height: 1000 }, userAgent },
	phone: PHONE,
	'phone-keyboard': { viewport: PHONE.viewport, userAgent },
};

export const PRESSABLE = [
	'button',
	'link',
	'radio',
	'checkbox',
	'switch',
	'menuitem',
	'tab',
	'option',
	'combobox',
] as const;
export const KEYS = [
	'Tab',
	'Shift+Tab',
	'Enter',
	'Space',
	'Escape',
	'ArrowUp',
	'ArrowDown',
	'ArrowLeft',
	'ArrowRight',
] as const;

type Role = (typeof PRESSABLE)[number] | 'textbox' | 'searchbox';

export interface Named {
	role: Role | Role[];
	name: string;
	/** Which of several controls with that name, from 1. */
	which?: number;
}

export interface ScoutCost {
	model: string;
	/** Read for the first time, read again from the cache, and written. */
	tokens: { fresh: number; cached: number; written: number };
	seconds: number;
}

export interface Logbook {
	role: string;
	/** What was done, in the words of a click path, and what the page answered. */
	steps: { did: string; at: string; answer: string }[];
	clicks: number;
	/** Errors nobody sees on the screen: answers of 500 and above, and exceptions of the page. */
	trouble: string[];
	report: ScoutReport | null;
	cost: ScoutCost | null;
}

const quoted = ({ role, name, which }: Named) => `'${[role].flat()[0]}', '${name}'${which ? `, number ${which}` : ''}`;

/** Why the page did not let the scout do something, in words a scout can act on. */
class Refusal extends Error {}

/** One browser that belongs to one role, and the record of what was done with it. */
export class Scout {
	readonly logbook: Logbook;
	#screen = '';
	#asking = 0;
	#lastAsked = 0;

	private constructor(
		readonly page: Page,
		readonly equipment: Equipment,
		role: string,
	) {
		this.logbook = { role, steps: [], clicks: 0, trouble: [], report: null, cost: null };
		page.on('request', () => this.#asked(1));
		page.on('requestfinished', () => this.#asked(-1));
		page.on('requestfailed', () => this.#asked(-1));
		page.on('response', (response) => {
			if (response.status() >= 500) this.#trouble(`${response.status()} from ${response.url()}`);
		});
		page.on('pageerror', (error) => this.#trouble(error.message));
	}

	static async enter(
		browser: Browser,
		{ role, resident, page }: { role: ScoutRole; resident: Resident | null; page: string },
	): Promise<Scout> {
		const context = await browser.newContext({ ...SCREEN[role.equipment], baseURL: SITE_ORIGIN, locale: 'en-US' });
		context.setDefaultTimeout(ACTION_DEADLINE_MS);
		if (resident)
			await context.addCookies([resident.cookie, { name: CONSENT_COOKIE, value: 'necessary', url: SITE_ORIGIN }]);
		const scout = new Scout(await context.newPage(), role.equipment, role.name);
		if (resident) await scout.#open(SIGNED_IN_PAGE);
		await scout.#open(page);
		scout.#screen = await scout.#read();
		return scout;
	}

	get stepsLeft(): number {
		return STEPS_ALLOWED - this.logbook.steps.length;
	}

	get firstScreen(): string {
		return partOf(this.#screen);
	}

	look(part?: number): Promise<string> {
		return this.#step(`look(${part ?? 1})`, async () => {
			this.#screen = await this.#read();
			return partOf(this.#screen, part);
		});
	}

	press(control: Named): Promise<string> {
		return this.#step(`press(${quoted(control)})`, async () => {
			const target = await this.#find(control);
			this.logbook.clicks++;
			await this.#touch(target);
			return this.#change();
		});
	}

	write(field: string, words: string, isReplacing = false): Promise<string> {
		return this.#step(`write('${field}', '${words}'${isReplacing ? ', instead of what it held' : ''})`, async () => {
			const box = await this.#find({ role: ['textbox', 'searchbox', 'combobox'], name: field });
			await this.#touch(box);
			await this.page.keyboard.press(isReplacing ? 'ControlOrMeta+A' : 'ControlOrMeta+End');
			await this.page.keyboard.type(words);
			return this.#change();
		});
	}

	type(words: string): Promise<string> {
		return this.#step(`type('${words}')`, async () => {
			await this.page.keyboard.type(words);
			return this.#change();
		});
	}

	keys(key: (typeof KEYS)[number], times: number): Promise<string> {
		return this.#step(`keys('${key}', ${times})`, async () => {
			const passed: string[] = [];
			for (let time = 0; time < times; time++) {
				await this.page.keyboard.press(key);
				passed.push(await this.#focused());
			}
			if (key === 'Enter' || key === 'Space') this.logbook.clicks += times;
			return `The focus went to:\n${passed.join('\n')}\n${await this.#change()}`;
		});
	}

	go(address: string): Promise<string> {
		return this.#step(`go('${address}')`, async () => {
			if (address === 'back') await this.page.goBack();
			else if (/^\/(?!\/)/.test(address)) await this.#open(address);
			else throw new Refusal('An address begins with a single "/", or is the word "back".');
			this.#screen = await this.#read();
			return `The screen now:\n${partOf(this.#screen)}`;
		});
	}

	async leave(report: ScoutReport): Promise<void> {
		this.logbook.report = report;
		await this.page.context().close();
	}

	async #step(did: string, act: () => Promise<string>): Promise<string> {
		if (this.stepsLeft <= 0) return 'You have no steps left. Call `report` now.';
		const step = { did, at: new URL(this.page.url()).pathname, answer: '' };
		this.logbook.steps.push(step);
		try {
			step.answer = await act();
		} catch (cause) {
			step.answer = cause instanceof Refusal ? cause.message : `The page did not let you do that: ${firstLine(cause)}`;
		}
		return `${step.answer}\n(${this.stepsLeft} steps left)`;
	}

	#touch(target: Locator): Promise<void> {
		return this.equipment === 'phone' ? target.tap() : target.click();
	}

	async #find({ role, name, which }: Named): Promise<Locator> {
		const roles = [role].flat();
		const [ground, ...lists] = await this.#reachable();
		const all = [ground, ...lists]
			.flatMap((place) => roles.map((one) => place.getByRole(one, { name, exact: true })))
			.reduce((found, more) => found.or(more))
			.filter({ visible: true });
		const count = await all.count();
		if (count === 0) throw new Refusal(`The screen has no ${roles[0]} with exactly the name "${name}".`);
		if (count > 1 && !which)
			throw new Refusal(`${count} controls have this name. Say with \`which\` the one you mean, from 1 at the top.`);
		return all.nth((which ?? 1) - 1);
	}

	/** The dialog that covers everything else, or the page, and the lists that opened outside of it. */
	async #reachable(): Promise<Locator[]> {
		const dialogs = this.page.locator(IN_FRONT).filter({ visible: true });
		if ((await dialogs.count()) === 0) return [this.page.locator('body')];
		const lists = await this.page.locator(OPEN_LIST).filter({ visible: true }).all();
		const isOutside = (list: Locator) => list.evaluate((element, front) => !element.closest(front), IN_FRONT);
		const outside = [];
		for (const list of lists) if (await isOutside(list)) outside.push(list);
		return [dialogs.last(), ...outside];
	}

	async #read(): Promise<string> {
		await this.#settled();
		const [ground, ...lists] = await this.#reachable();
		const [seen, ...inLists] = await Promise.all([ground, ...lists].map((place) => place.ariaSnapshot()));
		if ((await this.page.locator(IN_FRONT).filter({ visible: true }).count()) === 0) return readable(seen);
		const messages = this.page.locator('[role=status], [role=alert]').filter({ visible: true, hasText: /\S/ });
		const outside = await messages.evaluateAll(
			(elements, front) => elements.filter((one) => !one.closest(front)).map((one) => one.textContent ?? ''),
			IN_FRONT,
		);
		return [
			'A dialog covers the page:',
			readable(seen),
			...inLists.map(readable),
			...outside.map((text) => `- message: ${text.trim().slice(0, LONGEST_MESSAGE)}`),
		].join('\n');
	}

	async #change(): Promise<string> {
		const before = this.#screen;
		this.#screen = await this.#read();
		return changeOf(before, this.#screen);
	}

	async #focused(): Promise<string> {
		const focus = this.page.locator(':focus');
		if ((await focus.count()) === 0) return '- nothing';
		return readable(await focus.last().ariaSnapshot()).split('\n')[0] || '- something without a name';
	}

	async #open(path: string): Promise<void> {
		await this.page.goto(path);
		await this.page.locator(STARTED).waitFor({ state: 'attached' });
	}

	#asked(difference: 1 | -1): void {
		this.#asking += difference;
		this.#lastAsked = performance.now();
	}

	/** Waits until the page has asked the site for nothing during a moment. */
	async #settled(): Promise<void> {
		const began = performance.now();
		do await this.page.waitForTimeout(QUIET_MS / 2);
		while (
			performance.now() - began < LONGEST_WAIT_MS &&
			(performance.now() - Math.max(began, this.#lastAsked) < QUIET_MS || this.#asking > 0)
		);
	}

	#trouble(what: string): void {
		this.logbook.trouble.push(`step ${this.logbook.steps.length}: ${what}`);
	}
}

const firstLine = (cause: unknown) => (cause instanceof Error ? cause.message : String(cause)).split('\n')[0];
