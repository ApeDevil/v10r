import { describe, expect, it } from 'vitest';
import type { BuildOutputConfig } from '../../build/carry-vercel-json.ts';
import { decide } from '../../perf/serve-build-output.ts';
import type { CrawlSite, SiteAnswer } from '../crawl-regression.ts';
import { ARCHITECTURES, type ArchitectureName } from './architectures.ts';
import { isPageData, walk } from './workloads.ts';

const PAGE = '/[[locale=locale]]/(public)/ontology';
const FORM = '/[[locale=locale]]/(public)/form';
const TABLE: BuildOutputConfig = {
	version: 3,
	routes: [
		{ src: '^/form$', missing: [{ type: 'cookie', key: 'palette' }], dest: '/form/_form.html' },
		{ src: '^/chatbot$', missing: [{ type: 'cookie', key: 'session' }], dest: '/chatbot/_signed-out.html' },
		{
			src: '^/send$',
			missing: [{ type: 'cookie', key: 'session' }],
			status: 303,
			headers: { Location: '$1/auth/login' },
		},
		{
			src: '^/ontology$',
			has: [{ type: 'query', key: 'perspective', value: 'wheel' }],
			dest: '/ontology/_perspective/wheel.html',
		},
		{ src: '^/ontology$', has: [{ type: 'query', key: 'q' }], dest: PAGE },
		{ handle: 'filesystem' },
		{ src: '^/ontology/?(?:/__data\\.json)?$', dest: PAGE },
		{ src: '^/form/?$', dest: FORM },
		{ src: '^/send/?$', dest: FORM },
		{ src: '^/chatbot/?$', dest: FORM },
	],
};
const FILES = [
	'/ontology',
	'/form/_form.html',
	'/chatbot/_signed-out.html',
	'/ontology/_perspective/wheel.html',
	'/ontology.png',
];

function answeredBy(name: ArchitectureName, address: string) {
	const url = new URL(address, 'https://v10r.test');
	const architecture = ARCHITECTURES.find((candidate) => candidate.name === name);
	if (!architecture) throw new Error(name);
	const { answeredBy, target, status } = decide(
		architecture.route(TABLE),
		{ path: url.pathname, query: url.searchParams, headers: new Headers() },
		(path) => (FILES.includes(path) ? path : null),
		(path) => path === PAGE || path === FORM,
	);
	return target ?? `${answeredBy} ${status}`;
}

describe('delivery architectures', () => {
	it('render every public page, and still serve assets as files', () => {
		expect(answeredBy('rendered', '/ontology')).toBe(PAGE);
		expect(answeredBy('rendered', '/form')).toBe(FORM);
		expect(answeredBy('rendered', '/ontology.png')).toBe('/ontology.png');
	});

	it('look a file up without reading the request', () => {
		expect(answeredBy('file-lookup', '/ontology?q=rate')).toBe('/ontology');
		expect(answeredBy('file-lookup', '/ontology?perspective=wheel')).toBe('/ontology');
		expect(answeredBy('file-lookup', '/form')).toBe(FORM);
		expect(answeredBy('declared', '/ontology?q=rate')).toBe(PAGE);
	});

	it('leave one group of rules out at a time', () => {
		const answers = (name: ArchitectureName) =>
			['/ontology?perspective=wheel', '/form', '/send'].map((address) => answeredBy(name, address));
		expect(answers('declared')).toEqual(['/ontology/_perspective/wheel.html', '/form/_form.html', 'route 303']);
		expect(answers('without-state-files')).toEqual(['/ontology', '/form/_form.html', 'route 303']);
		expect(answers('without-form-files')).toEqual(['/ontology/_perspective/wheel.html', FORM, 'route 303']);
		expect(answers('without-sign-in-rule')).toEqual(['/ontology/_perspective/wheel.html', '/form/_form.html', FORM]);
	});

	it('leave out the pages of a reader without an account', () => {
		expect(answeredBy('declared', '/chatbot')).toBe('/chatbot/_signed-out.html');
		expect(answeredBy('without-signed-out-files', '/chatbot')).toBe(FORM);
	});

	it('refuse a table without the rule they leave out', () => {
		const bare: BuildOutputConfig = { version: 3, routes: [{ handle: 'filesystem' }] };
		for (const { name, route } of ARCHITECTURES)
			if (name !== 'declared') expect(() => route(bare)).toThrow('delivery-architectures');
	});
});

describe('the crawler walk', () => {
	const bodies: Record<string, string> = {
		'/a': '<a href="/b">b</a><a href="/gone">gone</a>',
		'/b': '<a href="/a">a</a><a href="https://elsewhere.test/">out</a>',
	};
	const site: CrawlSite = {
		async answer(address) {
			const body = bodies[address] ?? '';
			const answer: Partial<SiteAnswer> = { body, location: address === '/old' ? '/b' : null };
			return { ...answer, answeredBy: body ? 'file' : 'route', target: body ? `${address}.html` : null } as SiteAnswer;
		},
	};

	it('visits each linked address and redirect target once and names the page that links to it', async () => {
		expect(await walk(site, ['/a', '/old'])).toEqual([
			{ address: '/a', from: null },
			{ address: '/old', from: null },
			{ address: '/b', from: '/a' },
			{ address: '/gone', from: '/a' },
		]);
	});
});

describe('a client navigation', () => {
	const answered = (data: object, status = 200) => isPageData({ status, body: JSON.stringify(data) });

	it('counts as served only when every part of the page arrived', () => {
		expect(answered({ type: 'data', nodes: [{ type: 'data' }, null, { type: 'skip' }] })).toBe(true);
		expect(answered({ type: 'data', nodes: [{ type: 'data' }, { type: 'error', status: 500 }] })).toBe(false);
		expect(answered({ type: 'redirect', location: '/auth/login' })).toBe(false);
		expect(answered({ type: 'data', nodes: [] }, 503)).toBe(false);
	});
});
