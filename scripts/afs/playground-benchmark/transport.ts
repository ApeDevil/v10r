import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import http, { type IncomingMessage, type ServerResponse } from 'node:http';
import http2, { type Http2ServerRequest, type Http2ServerResponse } from 'node:http2';
import https from 'node:https';
import type { AddressInfo, Server } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { type Browser, chromium } from 'playwright';
import { spread } from '../break-even/statistics.ts';
import { catalogBar, shellReady, supplyLog } from './task-script.ts';
import { localOrigin } from './trial-line.ts';

const SLOW_PHONE_LINK = { latency: 150, downloadThroughput: (1.6 * 1e6) / 8, uploadThroughput: (0.75 * 1e6) / 8 };
const CPU_SLOWDOWN = 4;
const SETTLE_MS = 1500;
const USER_AGENT = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';
const CONNECTION_HEADERS = new Set(['connection', 'keep-alive', 'transfer-encoding']);
const PROTOCOLS = { 'HTTP/1.1': 'http/1.1', 'HTTP/2': 'h2' } as const;
const VARIANTS = ['eager', 'adaptive'] as const;

type ProtocolName = keyof typeof PROTOCOLS;

interface NotesOpening {
	editorMs: number;
	previewMs: number;
	files: number;
}

function argument(name: string): string | undefined {
	const at = process.argv.indexOf(`--${name}`);
	return at === -1 ? undefined : process.argv[at + 1];
}

const builds = (argument('builds') ?? 'current=http://localhost:4180').split(',').map((entry) => {
	const [name, origin] = entry.split('=');
	return { name, port: Number(new URL(localOrigin(origin)).port) };
});
const trials = Number(argument('trials') ?? 10);
const out = argument('out') ?? 'scripts/afs/playground-benchmark/results/transport.md';

function selfSignedCertificate() {
	const directory = mkdtempSync(join(tmpdir(), 'afs-transport-'));
	const [key, cert] = [join(directory, 'key.pem'), join(directory, 'cert.pem')];
	execFileSync(
		'openssl',
		[
			'req',
			'-x509',
			'-newkey',
			'rsa:2048',
			'-nodes',
			'-days',
			'1',
			'-subj',
			'/CN=localhost',
			'-keyout',
			key,
			'-out',
			cert,
		],
		{ stdio: 'ignore' },
	);
	const certificate = { key: readFileSync(key), cert: readFileSync(cert) };
	rmSync(directory, { recursive: true, force: true });
	return certificate;
}

function forwardTo(port: number) {
	const agent = new http.Agent({ keepAlive: true });
	return (request: IncomingMessage | Http2ServerRequest, response: ServerResponse | Http2ServerResponse) => {
		const headers = Object.fromEntries(Object.entries(request.headers).filter(([name]) => !name.startsWith(':')));
		const upstream = http.request(
			{ port, path: request.url, method: request.method, headers: { ...headers, host: `localhost:${port}` }, agent },
			(answer) => {
				const kept = Object.entries(answer.headers).filter(([name]) => !CONNECTION_HEADERS.has(name));
				(response as ServerResponse).writeHead(answer.statusCode ?? 502, Object.fromEntries(kept));
				answer.pipe(response as ServerResponse);
			},
		);
		upstream.on('error', () => (response as ServerResponse).destroy());
		request.pipe(upstream);
	};
}

async function listen(server: Server): Promise<string> {
	await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
	return `https://localhost:${(server.address() as AddressInfo).port}`;
}

async function openNotes(browser: Browser, url: string, protocol: ProtocolName): Promise<NotesOpening> {
	const context = await browser.newContext({
		viewport: { width: 1440, height: 900 },
		userAgent: USER_AGENT,
		ignoreHTTPSErrors: true,
	});
	try {
		const page = await context.newPage();
		await page.goto(url);
		await shellReady(page);
		await page.waitForTimeout(SETTLE_MS);
		const session = await context.newCDPSession(page);
		await session.send('Network.enable');
		await session.send('Network.emulateNetworkConditions', { offline: false, ...SLOW_PHONE_LINK });
		await session.send('Emulation.setCPUThrottlingRate', { rate: CPU_SLOWDOWN });
		await page.waitForTimeout(300);
		const before = await page.evaluate(() => performance.now());
		await catalogBar(page).getByRole('button', { name: 'Notes', exact: true }).click();
		await page.getByTestId('supply-document').locator('.markdown-prose').waitFor();
		const log = await supplyLog(page);
		const ofNotes = log.filter((event) => event.unit.id.startsWith('panel:document:'));
		const requested = ofNotes.find((event) => event.type === 'requested');
		const shown = ofNotes.find((event) => event.type === 'shown');
		if (!requested || !shown) throw new Error('Notes left no opening in the supply log.');
		const preview = ofNotes.find(
			(event) => event.type === 'acquired' && event.detail.dependency === 'code:notes-preview',
		);
		const fetched = await page.evaluate(
			(from) =>
				performance
					.getEntriesByType('resource')
					.filter((entry) => entry.startTime >= from && /\.(js|css)$/.test(new URL(entry.name).pathname))
					.map((entry) => (entry as PerformanceResourceTiming).nextHopProtocol),
			before,
		);
		const wrong = fetched.find((used) => used !== PROTOCOLS[protocol]);
		if (wrong !== undefined) throw new Error(`Expected ${protocol}, a file came over "${wrong}".`);
		return {
			editorMs: shown.at - requested.at,
			previewMs: Math.max(shown.at, preview?.at ?? 0) - requested.at,
			files: fetched.length,
		};
	} finally {
		await context.close();
	}
}

const certificate = selfSignedCertificate();
const arms: { build: string; protocol: ProtocolName; variant: string; url: string; openings: NotesOpening[] }[] = [];
for (const { name, port } of builds) {
	const origins: Record<ProtocolName, string> = {
		'HTTP/1.1': await listen(https.createServer(certificate, forwardTo(port))),
		'HTTP/2': await listen(http2.createSecureServer(certificate, forwardTo(port))),
	};
	for (const protocol of Object.keys(PROTOCOLS) as ProtocolName[])
		for (const variant of VARIANTS)
			arms.push({
				build: name,
				protocol,
				variant,
				url: `${origins[protocol]}/showcases/supply/desk/${variant}`,
				openings: [],
			});
}

const browser = await chromium.launch({
	executablePath: process.env.CHROMIUM_PATH || '/opt/pw-browsers/chromium',
	args: ['--disable-component-update', '--disable-background-networking'],
});
for (let trial = 0; trial < trials; trial += 1)
	for (let step = 0; step < arms.length; step += 1) {
		const arm = arms[(trial * 3 + step) % arms.length];
		arm.openings.push(await openNotes(browser, arm.url, arm.protocol));
	}

const range = (values: number[]) => {
	const { median } = spread(values);
	return `${median.toFixed(0)} [${Math.min(...values).toFixed(0)}–${Math.max(...values).toFixed(0)}]`;
};
const rows = arms.map(({ build, protocol, variant, openings }) => {
	const eager = arms.find((arm) => arm.build === build && arm.protocol === protocol && arm.variant === 'eager');
	const extra = (metric: 'editorMs' | 'previewMs') =>
		variant === 'eager'
			? '–'
			: (
					spread(openings.map((opening) => opening[metric])).median -
					spread((eager?.openings ?? []).map((opening) => opening[metric])).median
				).toFixed(0);
	return `| ${[
		build,
		protocol,
		variant,
		openings[0]?.files ?? 0,
		range(openings.map(({ editorMs }) => editorMs)),
		extra('editorMs'),
		range(openings.map(({ previewMs }) => previewMs)),
		extra('previewMs'),
	].join(' | ')} |`;
});
writeFileSync(
	out,
	`# First opening of Notes over HTTP/1.1 and HTTP/2 (generated)

Generated by \`bun run afs:playground:transport\`. Do not edit by hand.

Chromium ${browser.version()}, 1440x900, ${trials} trials per row in rotating order. Simulated slow link (150 ms, 1.6 Mbit/s down) and 4x CPU, switched on after the page had settled; Notes is the first panel opened. Both protocols go through the same local TLS proxy, so only the protocol differs. Median [min–max] in ms.

| Build | Protocol | Variant | Files fetched | Notes usable | over eager | With its preview | over eager |
|---|---|---|---:|---:|---:|---:|---:|
${rows.join('\n')}
`,
);
await browser.close();
process.exit(0);
