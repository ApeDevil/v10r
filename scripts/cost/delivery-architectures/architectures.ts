import type { BuildOutputConfig, BuildOutputRoute } from '../../build/carry-vercel-json.ts';

export type ArchitectureName =
	| 'rendered'
	| 'file-lookup'
	| 'declared'
	| 'without-state-files'
	| 'without-form-files'
	| 'without-signed-out-files'
	| 'without-sign-in-rule';

export interface Architecture {
	name: ArchitectureName;
	description: string;
	route(config: BuildOutputConfig): BuildOutputConfig;
}

const PUBLIC_PAGES = '/[[locale=locale]]/(public)';

function split(config: BuildOutputConfig): [BuildOutputRoute[], BuildOutputRoute[]] {
	const routes = config.routes ?? [];
	const lookup = routes.findIndex(({ handle }) => handle === 'filesystem');
	if (lookup === -1) throw new Error('delivery-architectures: the routing table has no file lookup');
	return [routes.slice(0, lookup), routes.slice(lookup)];
}

const pageAddress = (src: string) => `^(?=[^.]*(?:/__data\\.json)?$)${src.replace(/^\^/, '')}`;

function rendered(config: BuildOutputConfig): BuildOutputConfig {
	const [before, after] = split(config);
	const pages = after
		.filter(({ src, dest }) => src && dest?.startsWith(PUBLIC_PAGES))
		.map(({ src, dest }) => ({ src: pageAddress(src as string), dest }));
	if (pages.length === 0) throw new Error('delivery-architectures: no public page reaches a function');
	return { ...config, routes: [...pages, ...before, ...after] };
}

function without(rule: (route: BuildOutputRoute) => boolean) {
	return (config: BuildOutputConfig): BuildOutputConfig => {
		const [before, after] = split(config);
		const kept = before.filter((route) => !rule(route));
		if (kept.length === before.length)
			throw new Error('delivery-architectures: the rule to leave out is not in the table');
		return { ...config, routes: [...kept, ...after] };
	};
}

export const ARCHITECTURES: readonly Architecture[] = [
	{
		name: 'rendered',
		description: 'a function answers every public page; only the bounded address space limits the runs',
		route: rendered,
	},
	{
		name: 'file-lookup',
		description: 'a file when there is one, else the function; no rule reads the query, a cookie or a header',
		route: without((route) => Boolean(route.has || route.missing)),
	},
	{ name: 'declared', description: 'the table the build writes', route: (config) => config },
	{
		name: 'without-state-files',
		description: 'declared, with the Atlas perspectives rendered',
		route: without(({ dest }) => /\/_[a-z]+\/[^/]+\.html$/.test(dest ?? '')),
	},
	{
		name: 'without-form-files',
		description: 'declared, with the blank forms rendered',
		route: without(({ dest }) => /\/_form\.html$/.test(dest ?? '')),
	},
	{
		name: 'without-signed-out-files',
		description: 'declared, with the pages of a reader without an account rendered',
		route: without(({ dest }) => /\/_signed-out\.html$/.test(dest ?? '')),
	},
	{
		name: 'without-sign-in-rule',
		description: 'declared, with the function sending visitors to sign-in',
		route: without(({ status, headers }) => status === 303 && /\/auth\/login$/.test(headers?.Location ?? '')),
	},
];
