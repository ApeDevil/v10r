/**
 *   node --experimental-strip-types scripts/cost/dependency-footprint/record-client-modules.ts <out.json>
 *
 * Stops the build once the client bundle is known, so `.svelte-kit/output` is left incomplete.
 */
import { writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { createBuilder, type Plugin } from 'vite';
import { packagePathOf } from './package-closure.ts';

const outFile = process.argv[2];
if (!outFile) throw new Error('usage: record-client-modules.ts <out.json>');

const recorder: Plugin = {
	name: 'dependency-footprint-recorder',
	enforce: 'post',
	generateBundle: {
		order: 'post',
		handler(_options, bundle) {
			if (this.environment.name !== 'client') return;
			const packages: Record<string, { rendered: number; gzipEstimate: number }> = {};
			let clientGzip = 0;
			for (const chunk of Object.values(bundle)) {
				if (chunk.type !== 'chunk') continue;
				const gzip = gzipSync(chunk.code).length;
				clientGzip += gzip;
				const modules = Object.entries(chunk.modules);
				const rendered = modules.reduce((sum, [, module]) => sum + module.renderedLength, 0);
				for (const [id, module] of modules) {
					const path = packagePathOf(id) ?? '(app)';
					packages[path] ??= { rendered: 0, gzipEstimate: 0 };
					packages[path].rendered += module.renderedLength;
					packages[path].gzipEstimate += rendered ? (gzip * module.renderedLength) / rendered : 0;
				}
			}
			writeFileSync(outFile, `${JSON.stringify({ clientGzip, packages }, null, '\t')}\n`);
			process.exit(0);
		},
	},
};

const builder = await createBuilder({ mode: 'production', plugins: [recorder] });
await builder.buildApp();
throw new Error('the build finished without a client bundle');
