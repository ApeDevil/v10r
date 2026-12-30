import { expect, type Page } from '@playwright/test';

export interface MockedSupport {
	local: 'available' | 'downloadable' | 'unavailable';
	remote: 'available' | 'unavailable';
}

interface MockedWindow {
	recognitions: Array<{ processLocally: boolean; lang: string; stopped: boolean; aborted: boolean }>;
	say: (...results: string[]) => void;
	refuse: (error: string) => void;
}

export async function mockRecognition(page: Page, options: MockedSupport) {
	await page.addInitScript((given) => {
		const mocked = window as unknown as Record<string, unknown>;
		const recognitions: Array<Record<string, unknown>> = [];
		const status = { ...given };
		class Recognition {
			lang = '';
			stopped = false;
			aborted = false;
			onresult?: (event: unknown) => void;
			onerror?: (event: unknown) => void;
			onend?: () => void;
			start() {
				recognitions.push(this as unknown as Record<string, unknown>);
			}
			stop() {
				this.stopped = true;
				setTimeout(() => this.onend?.(), 50);
			}
			abort() {
				this.aborted = true;
			}
			static async available({ processLocally }: { processLocally: boolean }) {
				return processLocally ? status.local : status.remote;
			}
			static async install() {
				status.local = 'available';
				return true;
			}
		}
		Object.assign(Recognition.prototype, { processLocally: false });
		const latest = () => recognitions.at(-1) as unknown as Recognition;
		Object.assign(mocked, {
			SpeechRecognition: Recognition,
			recognitions,
			say: (...results: string[]) => latest().onresult?.({ results: results.map((transcript) => [{ transcript }]) }),
			refuse: (error: string) => {
				latest().onerror?.({ error });
				latest().onend?.();
			},
		});
	}, options);
}

export const recognitions = (page: Page) =>
	page.evaluate(() =>
		(window as unknown as MockedWindow).recognitions.map(({ processLocally, lang, stopped, aborted }) => ({
			processLocally,
			lang,
			stopped,
			aborted,
		})),
	);

export const listening = (page: Page) => expect.poll(async () => (await recognitions(page)).length).toBeGreaterThan(0);

export const say = (page: Page, ...results: string[]) =>
	page.evaluate((heard) => (window as unknown as MockedWindow).say(...heard), results);

export const refuse = (page: Page, error: string) =>
	page.evaluate((given) => (window as unknown as MockedWindow).refuse(given), error);
