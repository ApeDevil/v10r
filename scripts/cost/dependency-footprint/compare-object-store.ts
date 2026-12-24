/**
 *   node --experimental-strip-types scripts/cost/dependency-footprint/compare-object-store.ts
 */
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { build } from 'vite';

const PROCESSES = 15;
const NATIVE = join(import.meta.dirname, 'object-store-requests.ts');
const folder = mkdtempSync(join(process.cwd(), 'node_modules', '.object-store-'));

const SDK_ENTRY = `
import { S3Client, GetObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
const client = new S3Client({ region: 'auto', endpoint: 'https://a.example', credentials: { accessKeyId: 'a', secretAccessKey: 'b' } });
export const sign = (Key) => getSignedUrl(client, new GetObjectCommand({ Bucket: 'b', Key }), { expiresIn: 300 });
`;
const NATIVE_ENTRY = `
import { presignObjectUrl } from './object-store-requests.js';
const account = { bucketUrl: 'https://b.a.example', region: 'auto', accessKeyId: 'a', secretAccessKey: 'b' };
export const sign = async (key) => presignObjectUrl(account, { method: 'GET', key, expiresIn: 300 });
`;

const spread = (values: number[]) => {
	const sorted = values.toSorted((a, b) => a - b);
	return { median: sorted[Math.floor(sorted.length / 2)], min: sorted[0], max: sorted[sorted.length - 1] };
};

try {
	await build({
		configFile: false,
		logLevel: 'error',
		build: {
			outDir: folder,
			emptyOutDir: false,
			ssr: NATIVE,
			minify: false,
			rolldownOptions: { output: { entryFileNames: 'object-store-requests.js' } },
		},
	});
	writeFileSync(join(folder, 'sdk.mjs'), SDK_ENTRY);
	writeFileSync(join(folder, 'native.mjs'), NATIVE_ENTRY);

	const runs: Record<string, { importMs: number[]; firstMs: number[]; warmUs: number[]; heapMb: number[] }> = {};
	const names = ['sdk', 'native'];
	for (const name of names) runs[name] = { importMs: [], firstMs: [], warmUs: [], heapMb: [] };
	for (let run = 0; run < PROCESSES; run++) {
		for (const name of run % 2 ? names : names.toReversed()) {
			const child = spawnSync(
				'node',
				[
					'--expose-gc',
					'--input-type=module',
					'-e',
					`gc(); const h = process.memoryUsage().heapUsed; const a = performance.now();
const { sign } = await import(${JSON.stringify(join(folder, `${name}.mjs`))}); const b = performance.now();
await sign('k'); const c = performance.now(); gc(); const heap = process.memoryUsage().heapUsed - h;
for (let i = 0; i < 500; i++) await sign('k' + i);
const d = performance.now(); for (let i = 0; i < 500; i++) await sign('w' + i); const e = performance.now();
process.stdout.write(JSON.stringify([b - a, c - b, (e - d) * 2, heap / 1e6]));`,
				],
				{ encoding: 'utf8' },
			);
			if (child.status !== 0) throw new Error(child.stderr);
			const [importMs, firstMs, warmUs, heapMb] = JSON.parse(child.stdout);
			runs[name].importMs.push(importMs);
			runs[name].firstMs.push(firstMs);
			runs[name].warmUs.push(warmUs);
			runs[name].heapMb.push(heapMb);
		}
	}

	for (const name of names) {
		const metrics = Object.entries(runs[name]).map(([metric, values]) => [metric, spread(values)]);
		console.log(JSON.stringify({ name, ...Object.fromEntries(metrics) }));
	}
	const module = readFileSync(join(folder, 'object-store-requests.js'));
	console.log(JSON.stringify({ nativeModuleBytes: module.length, nativeModuleGzipBytes: gzipSync(module).length }));
	console.log(JSON.stringify({ node: process.version, processes: PROCESSES, warmCallsPerProcess: 500 }));
} finally {
	rmSync(folder, { recursive: true, force: true });
}
