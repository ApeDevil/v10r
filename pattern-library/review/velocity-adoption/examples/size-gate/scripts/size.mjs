import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';

const site = join(import.meta.dirname, '../dist');

function refuse(problem) {
	console.log(JSON.stringify({ ok: false, problems: [problem] }));
	process.exit(1);
}

if (!existsSync(join(site, 'build-mode.txt'))) refuse('There is no build: run npm run build first');
const mode = readFileSync(join(site, 'build-mode.txt'), 'utf8');
if (mode !== 'production') refuse(`This is a ${mode} build, only a production build is measured`);

const { ceilings, targets } = JSON.parse(readFileSync(join(import.meta.dirname, '../sizes.json'), 'utf8'));

function downloaded(page) {
	const html = readFileSync(join(site, page), 'utf8');
	const waiting = [...html.matchAll(/<(?:script|link)\b[^>]*?\b(?:src|href)="\/([^"]+\.js)"/g)].map(([, file]) => file);
	const files = new Set();
	for (let file = waiting.pop(); file; file = waiting.pop()) {
		if (files.has(file)) continue;
		files.add(file);
		const code = readFileSync(join(site, file), 'utf8');
		for (const [, next] of code.matchAll(/(?:\bfrom|\bimport)\s*["']\.\/([^"']+\.js)["']/g))
			waiting.push(`assets/${next}`);
	}
	return files;
}
const bytes = (file) => gzipSync(readFileSync(join(site, file))).length;
const kilobytes = (files) => files.reduce((sum, file) => sum + bytes(file), 0) / 1000;

const pages = Object.fromEntries(
	readdirSync(site)
		.filter((name) => name.endsWith('.html'))
		.map((name) => [name.replace(/\.html$/, ''), [...downloaded(name)]]),
);
const [first, ...others] = Object.values(pages);
const shared = kilobytes(first.filter((file) => others.every((files) => files.includes(file))));
const sizes = Object.fromEntries(Object.entries(pages).map(([name, files]) => [name, kilobytes(files)]));

const rows = [
	['shared', shared, ceilings.shared, targets.shared],
	...Object.entries(sizes).map(([page, size]) => [`page ${page}`, size, ceilings.pages[page], targets.pages[page]]),
];
const broken = rows.flatMap(([name, size, ceiling]) => {
	if (typeof ceiling !== 'number') return [`${name} has no ceiling in sizes.json`];
	return size > ceiling ? [`${name} grew to ${size} KB, its ceiling is ${ceiling} KB`] : [];
});
const wished = rows
	.filter(([, size, , target]) => size > target)
	.map(([name, size, , target]) => `${name}: ${size} KB is above the target of ${target} KB`);
const ok = broken.length === 0;
console.log(JSON.stringify({ ok, shared, pages: sizes, problems: [...broken, ...wished] }));
process.exitCode = ok ? 0 : 1;
