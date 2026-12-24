import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
	bundleBytes,
	explainModule,
	importChain,
	ownerOf,
	ownerShares,
	readFunctionBundles,
} from './function-bundles.ts';

let output: string;

const FILES: Record<string, string> = {
	'functions/![-]/large.func/.svelte-kit/vercel-tmp/index.js': 'import "../output/server/hooks.js";',
	'functions/![-]/large.func/.svelte-kit/output/server/hooks.js':
		"const jobs = () => import('./jobs.js');\nexport { jobs };",
	'functions/![-]/large.func/.svelte-kit/output/server/jobs.js': "import { S3 } from '@aws-sdk/client-s3';",
	'functions/![-]/large.func/node_modules/@aws-sdk/client-s3/index.js': 'x'.repeat(500),
	'functions/![-]/large.func/node_modules/@smithy/core/index.js': 'x',
	'functions/![-]/small.func/.svelte-kit/vercel-tmp/index.js': 'export {};',
	'functions/![-]/small.func/node_modules/@aws-sdk/client-s3/index.js': 'x'.repeat(100),
};

beforeAll(() => {
	output = mkdtempSync(join(tmpdir(), 'function-bundles-'));
	for (const [path, content] of Object.entries(FILES)) {
		mkdirSync(dirname(join(output, path)), { recursive: true });
		writeFileSync(join(output, path), content);
	}
	symlinkSync('![-]/small.func', join(output, 'functions/route.func'));
});

afterAll(() => rmSync(output, { recursive: true, force: true }));

describe('function bundle attribution', () => {
	it('counts each deployed bundle once, however many routes link to it', () => {
		const bundles = readFunctionBundles(output);
		expect(bundles.map((bundle) => bundle.name)).toEqual(['![-]/large.func', '![-]/small.func']);
		expect(bundleBytes(bundles[1])).toBe(110);
	});

	it('assigns bytes to the package or the server output that owns them', () => {
		expect(ownerOf('node_modules/a/node_modules/@b/c/x.js')).toBe('@b/c');
		const share = ownerShares(readFunctionBundles(output)).find(({ owner }) => owner === '@aws-sdk/client-s3');
		expect(share?.bytesPerBundle).toEqual([500, 100]);
	});

	it('names the import chain that brought a module in, and says when nothing reaches it', () => {
		const [large, small] = readFunctionBundles(output);
		expect(importChain(large.directory, '@aws-sdk/client-s3')).toEqual([
			'index.js',
			'hooks.js',
			'jobs.js (dynamic)',
			'@aws-sdk/client-s3',
		]);
		expect(importChain(small.directory, '@aws-sdk/client-s3')).toBeNull();
	});

	it('tells a package that only another package imports from one the bundle does not hold', () => {
		const [large, small] = readFunctionBundles(output);
		expect(explainModule(large, '@smithy/core')).toBe('in the bundle, imported only from inside another package');
		expect(explainModule(small, '@smithy/core')).toBe('not in this bundle');
	});
});
