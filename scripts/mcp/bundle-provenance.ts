import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { relative, resolve } from 'node:path';
import type { BunPlugin } from 'bun';

export const REPO_ROOT = resolve(import.meta.dir, '../..');

export interface ProvenancedBundle {
	body: string;
	digest: string;
	inputs: string[];
	packages: string[];
}

interface BundleRequest {
	entry: string;
	target: 'bun' | 'node';
	plugins?: BunPlugin[];
	define?: Record<string, string>;
	extraInputs?: string[];
}

function packageOf(path: string): string | null {
	const match = /node_modules\/((?:@[^/]+\/)?[^/]+)\//.exec(path);
	if (!match) return null;
	const name = match[1];
	const manifest = JSON.parse(readFileSync(resolve(REPO_ROOT, 'node_modules', name, 'package.json'), 'utf8')) as {
		version: string;
	};
	return `${name}@${manifest.version}`;
}

export function sha256Hex(content: string | Uint8Array): string {
	return createHash('sha256').update(content).digest('hex');
}

export async function bundleWithProvenance(request: BundleRequest): Promise<ProvenancedBundle> {
	const loaded = new Set<string>();
	const result = await Bun.build({
		entrypoints: [request.entry],
		target: request.target,
		format: 'esm',
		minify: true,
		define: request.define,
		plugins: [
			{
				name: 'record-inputs',
				setup(builder) {
					builder.onLoad({ filter: /.*/ }, (args) => {
						loaded.add(args.path);
						return undefined;
					});
				},
			},
			...(request.plugins ?? []),
		],
	});
	if (!result.success) {
		throw new Error(`bun build failed:\n${result.logs.map(String).join('\n')}`);
	}
	for (const extra of request.extraInputs ?? []) loaded.add(resolve(REPO_ROOT, extra));
	const inputs = [...loaded]
		.filter((path) => !path.includes('/node_modules/'))
		.map((path) => relative(REPO_ROOT, path))
		.sort();
	const dependencyFiles = [...loaded]
		.filter((path) => path.includes('/node_modules/'))
		.map((path) => ({ path, key: path.slice(path.lastIndexOf('/node_modules/') + 1) }))
		.sort((a, b) => a.key.localeCompare(b.key));
	const packages = [...new Set([...loaded].map(packageOf).filter((name): name is string => name !== null))].sort();
	const hash = createHash('sha256');
	for (const input of inputs) {
		hash.update(`${input}\0`);
		hash.update(readFileSync(resolve(REPO_ROOT, input)));
		hash.update('\0');
	}
	for (const file of dependencyFiles) {
		hash.update(`${file.key}\0`);
		hash.update(readFileSync(file.path));
		hash.update('\0');
	}
	for (const pkg of packages) hash.update(`${pkg}\0`);
	return { body: await result.outputs[0].text(), digest: hash.digest('hex'), inputs, packages };
}
