import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = process.cwd();
const CRATE = 'crates/signed-update';
const MANIFEST = 'check-manifest.json';
const CHECK_SCRIPT = 'scripts/signed-update/check.sh';

const manifest: { checkedWith: string; inputs: Record<string, string> } = JSON.parse(
	readFileSync(join(ROOT, CRATE, MANIFEST), 'utf8'),
);

const crateFiles = readdirSync(join(ROOT, CRATE), { recursive: true, withFileTypes: true })
	.filter((entry) => entry.isFile())
	.map((entry) => join(entry.parentPath, entry.name).slice(ROOT.length + 1))
	.filter((path) => !path.startsWith(`${CRATE}/target/`) && path !== `${CRATE}/${MANIFEST}`);

describe('signed-update checks', () => {
	it('ran on every file as it is now', () => {
		const current = Object.fromEntries(
			[...crateFiles, CHECK_SCRIPT].map((path) => [
				path,
				createHash('sha256')
					.update(readFileSync(join(ROOT, path)))
					.digest('hex'),
			]),
		);
		expect(manifest.inputs, `run bash ${CHECK_SCRIPT} and commit its output`).toEqual(current);
	});

	it('ran with the pinned compiler', () => {
		const pinned = /channel = "([^"]+)"/.exec(readFileSync(join(ROOT, CRATE, 'rust-toolchain.toml'), 'utf8'))?.[1];
		expect(manifest.checkedWith).toContain(`rustc ${pinned} `);
	});
});
