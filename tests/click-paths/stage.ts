import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { type Browser, type BrowserContextOptions, devices } from '@playwright/test';
import { SITE_ORIGIN } from '../../scripts/local-world/world-places.ts';
import { CONSENT_COOKIE } from '../../src/lib/analytics/consent-cookie.ts';
import { type Effort, Person, type Way } from './person.ts';

const run = promisify(execFile);

const { defaultBrowserType: _, ...PHONE } = devices['Pixel 7'];
const DESKTOP: BrowserContextOptions = { viewport: { width: 1440, height: 1000 } };

const SCREEN: Record<Way, BrowserContextOptions> = { desktop: DESKTOP, keyboard: DESKTOP, phone: PHONE };

interface Past {
	accountDays?: number;
	/** Seed type and id of the tribe they are already in. */
	tribe?: string;
	memberDays?: number;
}

type Cookie = { name: string; value: string; url: string; secure: boolean };

/** Where one task is done: people with browsers of their own, on ground nobody else uses. */
export class Stage {
	readonly ground = `clicks-${crypto.randomUUID().slice(0, 8)}`;
	#counted: Effort | null = null;

	constructor(
		readonly browser: Browser,
		readonly way: Way,
	) {}

	get counted(): Effort {
		if (!this.#counted) throw new Error('The task counted nothing: do it inside stage.count');
		return this.#counted;
	}

	async people(count: number, past: Past = {}): Promise<Person[]> {
		const { accountDays = 0, memberDays = 0, tribe } = past;
		const asked = ['--count', `${count}`, '--account-days', `${accountDays}`, '--member-days', `${memberDays}`];
		if (tribe) asked.push('--tribe', tribe);
		const { stdout } = await run('bun', ['run', '--silent', 'world:residents', ...asked]);
		const residents = JSON.parse(stdout) as { cookie: Cookie }[];
		return Promise.all(residents.map(({ cookie }) => this.#enter(cookie)));
	}

	async person(past: Past = {}): Promise<Person> {
		const [person] = await this.people(1, past);
		return person;
	}

	/** Everything between the page a task begins on and the sight that shows it is done. */
	async count(person: Person, walk: () => Promise<void>): Promise<void> {
		if (this.#counted) throw new Error('One task counts once');
		person.effort = { clicks: 0, fields: 0, steps: 0 };
		await walk();
		this.#counted = person.effort;
	}

	async #enter(cookie: Cookie): Promise<Person> {
		const context = await this.browser.newContext({ ...SCREEN[this.way], baseURL: SITE_ORIGIN, locale: 'en-US' });
		await context.addCookies([cookie, { name: CONSENT_COOKIE, value: 'necessary', url: SITE_ORIGIN }]);
		return new Person(await context.newPage(), this.way);
	}
}
