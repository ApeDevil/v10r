import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const { chromium: installed } = createRequire(import.meta.url)('playwright');

const { browser } = JSON.parse(readFileSync(new URL('limits.json', import.meta.url), 'utf8'));

export const chromium = {
	launch: (options = {}) => installed.launch({ executablePath: browser, ...options }),
};
