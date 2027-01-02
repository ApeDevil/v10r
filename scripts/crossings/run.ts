import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { selectServices } from './measured-services.ts';
import { describeProof, keepLatestProofs, type TransportProof } from './proof-record.ts';
import { hybridOfferObstacle, measureTransport } from './transport-proof.ts';

const RECORD_FILE = new URL('./transport-proofs.json', import.meta.url);
const PROXY_VARIABLES = ['HTTPS_PROXY', 'https_proxy', 'ALL_PROXY', 'all_proxy'];

async function main(): Promise<void> {
	const proxy = PROXY_VARIABLES.find((variable) => process.env[variable]);
	if (proxy) throw new Error(`${proxy} is set: the result would describe the proxy, not the service`);
	const obstacle = hybridOfferObstacle();
	if (obstacle) throw new Error(obstacle);

	const { measurable, skipped } = selectServices(process.env);
	for (const { service, reason } of skipped) console.log(`${service}: not measured (${reason})`);
	if (measurable.length === 0) throw new Error('no service to measure');

	const proofs = await Promise.all(
		measurable.map(async ({ service, endpoint }): Promise<TransportProof> => {
			const measurement = await measureTransport(endpoint);
			return {
				service,
				measuredAt: new Date().toISOString(),
				runtime: { node: process.versions.node, openssl: process.versions.openssl },
				...measurement,
			};
		}),
	);
	for (const proof of proofs) console.log(describeProof(proof));

	const earlier: TransportProof[] = existsSync(RECORD_FILE) ? JSON.parse(readFileSync(RECORD_FILE, 'utf8')) : [];
	writeFileSync(RECORD_FILE, `${JSON.stringify(keepLatestProofs(earlier, proofs), null, '\t')}\n`);
}

try {
	await main();
} catch (error) {
	console.error(`not measured: ${error instanceof Error ? error.message : String(error)}`);
	process.exitCode = 2;
}
