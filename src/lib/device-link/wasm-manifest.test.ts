import { createHash } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';

const repoRoot = new URL('../../../', import.meta.url);
const CRATE = 'crates/device-link';
const WASM = 'src/lib/device-link/wasm';
const BUILD_SCRIPT = 'scripts/device-link/build.sh';

interface DeviceLinkBuild {
	image: string;
	bindgenVersion: string;
	inputs: Record<string, string>;
	outputs: Record<string, string>;
}

const read = (path: string) => readFile(new URL(path, repoRoot));
const manifest: DeviceLinkBuild = JSON.parse(String(await read(`${WASM}/build-manifest.json`)));

async function filesUnder(directory: string): Promise<string[]> {
	const names = await readdir(new URL(`${directory}/`, repoRoot), { withFileTypes: true });
	const found = await Promise.all(
		names
			.filter((entry) => entry.name !== 'target')
			.map((entry) =>
				entry.isDirectory() ? filesUnder(`${directory}/${entry.name}`) : [`${directory}/${entry.name}`],
			),
	);
	return found.flat();
}

describe('device-link WebAssembly freshness', () => {
	it.each(
		Object.entries({ ...manifest.inputs, ...manifest.outputs }),
	)('%s is what the last build saw', async (path, hash) => {
		const current = createHash('sha256')
			.update(await read(path))
			.digest('hex');
		expect(current, `run ${BUILD_SCRIPT} and commit its output`).toBe(hash);
	});

	it('covers every source and every artifact', async () => {
		const sources = [...(await filesUnder(CRATE)), BUILD_SCRIPT];
		expect(sources.sort()).toEqual(Object.keys(manifest.inputs).sort());
		const artifacts = (await filesUnder(WASM)).filter((path) => !path.endsWith('/build-manifest.json'));
		expect(artifacts.sort()).toEqual(Object.keys(manifest.outputs).sort());
	});

	it('builds with one pinned toolchain', async () => {
		const script = String(await read(BUILD_SCRIPT));
		expect(manifest.image).toMatch(/@sha256:[0-9a-f]{64}$/);
		expect(script).toContain(`RUST_IMAGE="${manifest.image}"`);
		expect(script).toContain(`BINDGEN_VERSION="${manifest.bindgenVersion}"`);
		const wasmBindgen = `wasm-bindgen = { version = "=${manifest.bindgenVersion}"`;
		expect(String(await read(`${CRATE}/Cargo.toml`))).toContain(wasmBindgen);
	});
});
