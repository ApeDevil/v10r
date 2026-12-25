import { createRequire } from 'node:module';

const { chromium: installed } = createRequire(import.meta.url)('playwright');

export const chromium = {
	launch: (options = {}) =>
		installed.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE, ...options }),
};
