import { expect, it } from 'vitest';
import { SIGNED_OUT_PAGE_FILES } from '../../src/lib/server/http/static-delivery.ts';
import { signedOutPageFileJobs } from './signed-out-page-files.ts';

it('writes each signed-out page once per language, under no page address (#532)', () => {
	const jobs = signedOutPageFileJobs();
	expect(jobs).toHaveLength(SIGNED_OUT_PAGE_FILES.length * 3);
	expect(jobs).toContainEqual({
		address: '/ru/showcases/ai/chatbot',
		file: '/ru/showcases/ai/chatbot/_signed-out.html',
	});
});
