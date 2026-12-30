/**
 * Serve the deployment the build wrote (`.vercel/output`) on this machine, the way the platform
 * would: its routing table decides, per request, whether a file answers or a function runs.
 *
 * It exists to answer one question with the real artifacts: which requests cost an invocation?
 * A response says so (`x-answered-by: file | function | route`), and `/__build-output/stats`
 * counts both kinds, the bytes sent and the CPU the functions used.
 *
 *   bun run build && node --experimental-strip-types scripts/perf/serve-build-output.ts [--port 4180] [--conditional] [--files-only] [--compressed]
 *
 * `--conditional` gives every file an ETag and answers a matching `If-None-Match` with 304, as the
 * platform does for a file; off by default, so the byte counts of the existing probes do not move.
 *
 * `--files-only` leaves the functions out, as a host without functions would.
 *
 * `--compressed` sends text as brotli to a browser that takes it, as the platform does; off by default
 * for the same reason.
 *
 * It runs under Node, like the functions do on the platform.
 *
 * It reads the Build Output API the way its documentation describes it: routes in order, `src`
 * anchored, `methods`, `has` and `missing` conditions, `continue`, `$n` substitution, then the file lookup, then the
 * routes after it. It is not the platform: whatever Vercel's router does beyond that
 * description (limits, header precedence, caching) is not shown here.
 * Never point a crawler at production; this is what the crawl probe is pointed at instead.
 */
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { join, resolve } from 'node:path';
import { brotliCompressSync, constants } from 'node:zlib';
import type { BuildOutputConfig, BuildOutputRoute as Route } from '../build/carry-vercel-json.ts';

/** A `has` or `missing` condition: `value` is a regular expression the whole value must match. */
export type RouteCondition = NonNullable<Route['has']>[number];

const OUTPUT = resolve('.vercel/output');
const STATIC = join(OUTPUT, 'static');
const FUNCTIONS = join(OUTPUT, 'functions');

interface Decision {
	answeredBy: 'file' | 'function' | 'route';
	/** The file's path under the static directory, or the function's path under the functions directory. */
	target: string | null;
	status: number;
	headers: Record<string, string>;
}

/** What a request carries that a route can ask about. */
export interface RoutedRequest {
	method?: string;
	path: string;
	query: URLSearchParams;
	headers: Headers;
}

const patterns = new Map<string, RegExp>();
function anchored(source: string): RegExp {
	let pattern = patterns.get(source);
	if (!pattern) {
		pattern = new RegExp(`^(?:${source.replace(/^\^/, '').replace(/\$$/, '')})$`);
		patterns.set(source, pattern);
	}
	return pattern;
}

function cookieValue(headers: Headers, name: string): string | null {
	for (const pair of (headers.get('cookie') ?? '').split(';')) {
		const at = pair.indexOf('=');
		if (at !== -1 && pair.slice(0, at).trim() === name) return pair.slice(at + 1).trim();
	}
	return null;
}

function holds(condition: RouteCondition, request: RoutedRequest): boolean {
	const value =
		condition.type === 'query'
			? request.query.get(condition.key)
			: condition.type === 'cookie'
				? cookieValue(request.headers, condition.key)
				: request.headers.get(condition.key);
	if (value === null) return false;
	return condition.value === undefined || anchored(condition.value).test(value);
}

const applies = (route: Route, request: RoutedRequest) =>
	((route.methods as string[] | undefined)?.includes(request.method ?? 'GET') ?? true) &&
	(route.has ?? []).every((condition) => holds(condition, request)) &&
	!((route.missing ?? []) as RouteCondition[]).some((condition) => holds(condition, request));

const substitute = (template: string, match: RegExpExecArray) =>
	template.replace(/\$(\d)/g, (_, index: string) => match[Number(index)] ?? '');

/** Where the routing table sends one request. Pure: the two lookups are passed in. */
export function decide(
	config: BuildOutputConfig,
	request: RoutedRequest,
	fileAt: (path: string) => string | null,
	functionAt: (path: string) => boolean,
): Decision {
	const routes = config.routes ?? [];
	const filesystem = routes.findIndex((route) => route.handle === 'filesystem');
	const headers: Record<string, string> = {};
	let path = request.path;

	const walk = (from: number, to: number): Decision | null => {
		for (const route of routes.slice(from, to)) {
			if (!route.src) continue;
			const match = anchored(route.src).exec(path);
			if (!match || !applies(route, request)) continue;
			for (const [name, value] of Object.entries(route.headers ?? {})) headers[name] = substitute(value, match);
			if (route.status && !route.dest) {
				if (route.continue) continue;
				return { answeredBy: 'route', target: null, status: route.status, headers };
			}
			if (route.dest) {
				path = substitute(route.dest, match);
				if (functionAt(path)) return { answeredBy: 'function', target: path, status: 200, headers };
			}
			if (!route.continue) return null;
		}
		return null;
	};

	const early = walk(0, filesystem);
	if (early) return early;
	const file = fileAt(path);
	if (file) return { answeredBy: 'file', target: file, status: 200, headers };
	const late = walk(filesystem + 1, routes.length);
	if (late) return late;
	return { answeredBy: 'route', target: null, status: 404, headers };
}

if (process.argv[1]?.endsWith('serve-build-output.ts')) {
	const port = Number(process.argv[process.argv.indexOf('--port') + 1]) || 4180;
	const conditional = process.argv.includes('--conditional');
	const config = JSON.parse(readFileSync(join(OUTPUT, 'config.json'), 'utf-8')) as BuildOutputConfig;

	const servedAt = new Map(Object.entries(config.overrides ?? {}).map(([file, { path }]) => [`/${path}`, file]));
	const fileAt = (path: string): string | null => {
		const bare = path.length > 1 ? path.replace(/\/$/, '') : path;
		const overridden = servedAt.get(bare);
		if (overridden) return overridden;
		const candidate = join(STATIC, bare);
		if (!candidate.startsWith(STATIC)) return null;
		return existsSync(candidate) && statSync(candidate).isFile() ? bare.slice(1) : null;
	};
	const compressed = process.argv.includes('--compressed');
	const filesOnly = process.argv.includes('--files-only');
	const functionAt = (path: string) => !filesOnly && existsSync(join(FUNCTIONS, `${path}.func`));

	const handlers = new Map<string, { fetch: (request: Request) => Promise<Response> }>();
	async function functionFor(path: string) {
		const dir = join(FUNCTIONS, `${path}.func`);
		const entry = JSON.parse(readFileSync(join(dir, '.vc-config.json'), 'utf-8')).handler as string;
		const file = join(dir, entry);
		let handler = handlers.get(file);
		if (!handler) {
			handler = (await import(file)).default as { fetch: (request: Request) => Promise<Response> };
			handlers.set(file, handler);
		}
		return handler;
	}

	const stats = { file: 0, function: 0, route: 0, fileBytes: 0, functionBytes: 0, functionCpuMs: 0 };
	/** Per function route: how often it ran, how often it rendered (a 200), its bytes and its CPU. */
	const byFunction = new Map<string, { requests: number; rendered: number; bytes: number; cpuMs: number }>();
	const TYPES: Record<string, string> = {
		html: 'text/html; charset=utf-8',
		json: 'application/json',
		md: 'text/markdown; charset=utf-8',
		js: 'text/javascript',
		css: 'text/css',
		svg: 'image/svg+xml',
		png: 'image/png',
		txt: 'text/plain; charset=utf-8',
		xml: 'application/xml',
		webmanifest: 'application/manifest+json',
		wasm: 'application/wasm',
	};

	async function answer(incoming: Request): Promise<Response> {
		const url = new URL(incoming.url);
		if (url.pathname === '/__build-output/stats') {
			const functions = [...byFunction]
				.sort((a, b) => b[1].cpuMs - a[1].cpuMs)
				.map(([route, use]) => ({ route, ...use }));
			return Response.json({ ...stats, functions });
		}
		if (url.pathname === '/__build-output/reset') {
			for (const key of Object.keys(stats) as (keyof typeof stats)[]) stats[key] = 0;
			byFunction.clear();
			return Response.json(stats);
		}
		const decision = decide(
			config,
			{ method: incoming.method, path: url.pathname, query: url.searchParams, headers: incoming.headers },
			fileAt,
			functionAt,
		);
		stats[decision.answeredBy]++;
		const answered = { 'x-answered-by': decision.answeredBy };

		if (decision.answeredBy === 'function' && decision.target) {
			const handler = await functionFor(decision.target);
			const before = process.cpuUsage();
			const response = await handler.fetch(incoming);
			const body = await response.arrayBuffer();
			const used = process.cpuUsage(before);
			stats.functionCpuMs += (used.user + used.system) / 1000;
			stats.functionBytes += body.byteLength;
			const use = byFunction.get(decision.target) ?? { requests: 0, rendered: 0, bytes: 0, cpuMs: 0 };
			use.requests++;
			if (response.status === 200) use.rendered++;
			use.bytes += body.byteLength;
			use.cpuMs += (used.user + used.system) / 1000;
			byFunction.set(decision.target, use);
			const headers = new Headers(response.headers);
			// A header the function set wins over the same header from a route.
			for (const [name, value] of Object.entries(decision.headers)) if (!headers.has(name)) headers.set(name, value);
			headers.set('x-answered-by', 'function');
			const bodiless = response.status === 204 || response.status === 304;
			return new Response(bodiless ? null : body, { status: response.status, headers });
		}
		if (decision.answeredBy === 'file' && decision.target) {
			const body = readFileSync(join(STATIC, decision.target));
			const validator: Record<string, string> = conditional
				? { etag: `"${createHash('sha1').update(body).digest('hex')}"` }
				: {};
			if (conditional && incoming.headers.get('if-none-match') === validator.etag) {
				return new Response(null, { status: 304, headers: { ...decision.headers, ...answered, ...validator } });
			}
			stats.fileBytes += body.byteLength;
			const type = TYPES[decision.target.split('.').pop() ?? ''] ?? 'application/octet-stream';
			return new Response(body, { headers: { 'content-type': type, ...decision.headers, ...answered, ...validator } });
		}
		return new Response(null, { status: decision.status, headers: { ...decision.headers, ...answered } });
	}

	createServer(async (req, res) => {
		const headers = new Headers();
		for (const [name, value] of Object.entries(req.headers)) if (value) headers.set(name, [value].flat().join(', '));
		headers.set('x-forwarded-for', req.socket.remoteAddress?.replace(/^::ffff:/, '') ?? '127.0.0.1');
		headers.set('x-forwarded-proto', 'http');
		const chunks: Buffer[] = [];
		for await (const chunk of req) chunks.push(chunk as Buffer);
		const hasBody = req.method !== 'GET' && req.method !== 'HEAD';
		try {
			const response = await answer(
				new Request(`http://${req.headers.host}${req.url}`, {
					method: req.method,
					headers,
					body: hasBody ? Buffer.concat(chunks) : undefined,
				}),
			);
			const out: Record<string, string | string[]> = {};
			for (const [name, value] of response.headers) if (name !== 'set-cookie') out[name] = value;
			const cookies = response.headers.getSetCookie();
			if (cookies.length > 0) out['set-cookie'] = cookies;
			let sent: Buffer = Buffer.from(await response.arrayBuffer());
			const isText = /^(text\/|application\/(json|javascript|manifest)|image\/svg)/.test(String(out['content-type']));
			if (compressed && isText && sent.byteLength > 0 && headers.get('accept-encoding')?.includes('br')) {
				sent = brotliCompressSync(sent, { params: { [constants.BROTLI_PARAM_QUALITY]: 5 } });
				out['content-encoding'] = 'br';
				delete out['content-length'];
			}
			res.writeHead(response.status, out);
			res.end(sent);
		} catch (error) {
			console.error(req.url, error);
			res.writeHead(500).end();
		}
	}).listen(port, () => console.log(`serve-build-output: ${OUTPUT} on http://localhost:${port}`));
}
