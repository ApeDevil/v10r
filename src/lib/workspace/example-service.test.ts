import { expect, it } from 'vitest';
import { createExampleService, EXAMPLE_PLANS, exampleService } from './example-service.ts';
import { newDocumentId, newProjectId } from './identity.ts';
import { accepted, refusalOf } from './storage-answers.fixture.ts';

it('marks every limit as an example and starts with nothing used', async () => {
	const usage = await (await createExampleService()).usage();
	expect(usage.map(({ resource }) => resource)).toEqual(EXAMPLE_PLANS.map(({ resource }) => resource));
	for (const allowance of usage) expect(allowance).toMatchObject({ basis: 'example', used: 0 });
});

it('counts stored projects and remote runs on one set of allowances', async () => {
	const { storage, usage, remote } = await createExampleService();
	const project = newProjectId();
	accepted(await storage.createProject({ id: project, name: 'Plans' }));
	accepted(await storage.createDocument(project, { id: newDocumentId(), path: 'a.md' }, 'twelve bytes'));
	const request = new TextEncoder().encode(JSON.stringify({ run: 'one', job: 'index-documents', documents: [] }));
	await remote.send(request);
	const used = Object.fromEntries((await usage()).map((allowance) => [allowance.resource, allowance.used]));
	expect(used).toEqual({
		'storage-bytes': 12,
		'transfer-bytes': request.length,
		'compute-seconds': 1,
		'ai-tokens': 0,
	});
});

it('takes other plans, and refuses what does not fit them', async () => {
	const { storage } = await createExampleService(EXAMPLE_PLANS.map((plan) => ({ ...plan, included: 5 })));
	const project = newProjectId();
	accepted(await storage.createProject({ id: project, name: 'Plans' }));
	const create = storage.createDocument(project, { id: newDocumentId(), path: 'a.md' }, 'twelve bytes');
	expect(refusalOf(await create)).toBe('no-space');
});

it('is the same one for the whole tab', async () => {
	expect(await exampleService()).toBe(await exampleService());
});
