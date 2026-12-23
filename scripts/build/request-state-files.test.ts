import { describe, expect, it } from 'vitest';
import { ATLAS_PERSPECTIVES } from '../../src/lib/ontology/atlas-layout.ts';
import { requestStateFileJobs } from './request-state-files.ts';

describe('requestStateFileJobs', () => {
	it('writes every Atlas perspective but the page default once per language, beside the page and under no page address (#200)', () => {
		const jobs = requestStateFileJobs();
		expect(jobs).toHaveLength((ATLAS_PERSPECTIVES.length - 1) * 3);
		expect(jobs.some((job) => job.query === 'perspective=constellation')).toBe(false);
		expect(new Set(jobs.map((job) => job.file)).size).toBe(jobs.length);
		expect(jobs).toContainEqual({
			address: '/de/ontology',
			query: 'perspective=wheel',
			file: '/de/ontology/_perspective/wheel.html',
		});
		for (const job of jobs) expect(job.file).toMatch(/^(?:\/(?:de|ru))?\/ontology\/_perspective\/[a-z]+\.html$/);
	});
});
