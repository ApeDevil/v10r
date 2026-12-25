import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

const [need, folder] = process.argv.slice(2);

function chartLibrary() {
	let seed = 20261224;
	const next = () => {
		seed = (Math.imul(seed, 1103515245) + 12345) >>> 0;
		return seed;
	};
	const shapes = Array.from(
		{ length: 2400 },
		() => `'${Array.from({ length: 5 }, () => next().toString(36)).join('')}'`,
	);
	return `const shapes: string[] = [\n\t${shapes.join(',\n\t')},\n];

export function drawChart(host: HTMLElement, values: number[]): void {
	const highest = Math.max(...values);
	host.replaceChildren(
		...values.map((value, index) => {
			const bar = document.createElement('div');
			bar.className = 'bar';
			bar.dataset.shape = shapes[(index * 97 + value) % shapes.length];
			bar.style.width = \`\${(100 * value) / highest}%\`;
			bar.textContent = String(value);
			return bar;
		}),
	);
}
`;
}

const page = (title, body, script) => `<!doctype html>
<html lang="en">
	<head>
		<meta charset="utf-8" />
		<meta name="viewport" content="width=device-width" />
		<title>${title}</title>
	</head>
	<body>
${body}
		<script type="module" src="${script}"></script>
	</body>
</html>
`;

const compilerOptions = { target: 'ES2024', strict: true, skipLibCheck: true };
const moduleProject = {
	'package.json': {
		type: 'module',
		private: true,
		scripts: { build: 'tsc', check: 'tsc --noEmit' },
		devDependencies: { typescript: '6.0.3', '@types/node': '22.19.1' },
	},
	'tsconfig.json': {
		compilerOptions: { ...compilerOptions, module: 'NodeNext', outDir: 'dist', rootDir: 'src', types: ['node'] },
		include: ['src'],
	},
	'src/index.ts': 'export {};\n',
};
const viteProject = {
	'package.json': {
		type: 'module',
		private: true,
		scripts: { build: 'vite build', check: 'tsc --noEmit' },
		devDependencies: { typescript: '6.0.3', '@types/node': '22.19.1', vite: '8.3.5' },
	},
	'tsconfig.json': {
		compilerOptions: {
			...compilerOptions,
			module: 'ESNext',
			moduleResolution: 'bundler',
			noEmit: true,
			types: ['vite/client'],
		},
		include: ['src'],
	},
};
const files = {
	'busy-page': {
		...viteProject,
		'index.html': page('Log reader', '\t\t<h1>Log reader</h1>', '/src/main.ts'),
		'src/main.ts': 'export {};\n',
		'public/glossary.json': { error: 'Something went wrong', warn: 'Worth a look', timeout: 'No answer in time' },
	},
	'size-gate': {
		...viteProject,
		'vite.config.ts': `import { defineConfig } from 'vite';

export default defineConfig({
	build: { rollupOptions: { input: ['index.html', 'article.html', 'map.html'] } },
});
`,
		...Object.fromEntries(
			['index', 'article', 'map'].map((name) => [
				`${name}.html`,
				page(
					name,
					`\t\t<h1>${name}</h1>\n\t\t<button id="open-chart">Open chart</button>\n\t\t<div id="chart"></div>`,
					`/src/${name}.ts`,
				),
			]),
		),
		'src/index.ts': "import './shell';\n\ndocument.body.dataset.page = 'index';\n",
		'src/article.ts': "import './shell';\n\ndocument.body.dataset.page = 'article';\n",
		'src/map.ts': "import './shell';\n\ndocument.body.dataset.page = 'map';\n",
		'src/shell.ts': `import { drawChart } from './vendor/chart';

const host = document.querySelector<HTMLElement>('#chart');
document.querySelector('#open-chart')?.addEventListener('click', () => {
	if (host) drawChart(host, [3, 1, 4, 1, 5, 9, 2, 6]);
});
`,
		'src/vendor/chart.ts': chartLibrary(),
	},
};

for (const [path, content] of Object.entries(files[need] ?? moduleProject)) {
	const target = join(folder, path);
	mkdirSync(dirname(target), { recursive: true });
	writeFileSync(target, typeof content === 'string' ? content : `${JSON.stringify(content, null, '\t')}\n`);
}
