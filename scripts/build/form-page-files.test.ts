import { describe, expect, it } from 'vitest';
import { PUBLIC_ROUTE_PREFIX } from '../../src/lib/server/http/crawlable-address.ts';
import { FORM_PAGE_FILES } from '../../src/lib/server/http/static-delivery.ts';
import type { ServerManifest } from './file-rendering.ts';
import { formPageFileJobs, withoutActions } from './form-page-files.ts';

describe('formPageFileJobs', () => {
	it('writes each form page once per language, under no page address (#414)', () => {
		const jobs = formPageFileJobs();
		expect(jobs).toHaveLength(FORM_PAGE_FILES.length * 3);
		expect(jobs).toContainEqual({
			address: '/ru/showcases/forms/basics/contact',
			file: '/ru/showcases/forms/basics/contact/_form.html',
		});
	});
});

describe('withoutActions', () => {
	const node = { server: { actions: { default: () => null }, prerender: false, load: () => null } };
	const manifest: ServerManifest = {
		nodes: [async () => node, async () => node],
		routes: [{ id: `${PUBLIC_ROUTE_PREFIX}/form`, page: { leaf: 1 } }],
	};

	it('takes the actions from the named page alone and leaves the build as it was', async () => {
		const adapted = withoutActions(manifest, ['/form']);
		expect((await adapted.nodes[1]()).server).toEqual({ ...node.server, actions: undefined, prerender: true });
		expect(await adapted.nodes[0]()).toBe(node);
		expect(await manifest.nodes[1]()).toBe(node);
	});

	it('turns a page that opts out in its universal load into a file too (#532)', async () => {
		const optedOut = { universal: { prerender: false } };
		const adapted = withoutActions({ ...manifest, nodes: [async () => node, async () => optedOut] }, ['/form']);
		expect((await adapted.nodes[1]()).universal).toEqual({ prerender: true });
		expect(optedOut.universal.prerender).toBe(false);
	});

	it('refuses a page the build does not have', () => {
		expect(() => withoutActions(manifest, ['/gone'])).toThrow('no page /gone');
	});
});
