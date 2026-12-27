import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join } from 'node:path';

const TYPES: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript' };

export type FolderFindings = Record<string, unknown>;

export const pause = (ms: number) => new Promise((done) => setTimeout(done, ms));

export async function until<T>(what: string, check: () => T | Promise<T>, timeoutMs = 8000): Promise<NonNullable<T>> {
	const deadline = Date.now() + timeoutMs;
	while (Date.now() < deadline) {
		const seen = await check();
		if (seen) return seen as NonNullable<T>;
		await pause(50);
	}
	throw new Error(`Timed out waiting for ${what}`);
}

export async function servePage(directory: string, port: number) {
	const requests: string[] = [];
	const server = createServer((request, response) => {
		requests.push(`${request.method} ${request.url}`);
		const path = new URL(request.url ?? '/', 'http://probe').pathname;
		const name = path === '/page.js' ? 'page.js' : 'page.html';
		response.setHeader('content-type', TYPES[extname(name)]);
		response.end(readFileSync(join(directory, name)));
	});
	await new Promise<void>((done) => server.listen(port, done));
	return { requests, close: () => server.close() };
}

const xdotool = (...args: string[]) => {
	try {
		return execFileSync('xdotool', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
	} catch {
		return '';
	}
};

const CLICK_PROTECTION_MS = 800;
const CHOOSER = '^Select ';

export const chooserIsOpen = () => xdotool('search', '--onlyvisible', '--name', CHOOSER) !== '';

export const press = (...keys: string[]) => xdotool('key', '--clearmodifiers', '--delay', '60', ...keys);

export const clickAt = (x: number, y: number) => xdotool('mousemove', String(x), String(y), 'click', '1');

export const capture = (path: string) => execFileSync('import', ['-window', 'root', path]);

export const questionIsOpen = () => {
	const pixel = execFileSync('import', ['-window', 'root', '-crop', '1x1+500+500', '-depth', '8', 'gray:-']);
	return pixel[0] < 200;
};

export async function untilAnswerable() {
	await until('the question over the page', questionIsOpen);
	await pause(CLICK_PROTECTION_MS);
}

export async function answerChooser(path: string) {
	await until('the folder chooser', chooserIsOpen);
	await pause(300);
	press('ctrl+l');
	await pause(200);
	press('ctrl+a');
	xdotool('type', '--delay', '4', path);
	await pause(300);
	for (let tries = 0; chooserIsOpen(); tries += 1) {
		if (tries === 5) throw new Error(`The folder chooser stayed open for ${path}`);
		press('Return');
		await pause(700);
	}
}

export async function chooseFolder(path: string) {
	await answerChooser(path);
	await untilAnswerable();
}
