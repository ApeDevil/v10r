import { describe, expect, it } from 'vitest';
import { classifyWindow, compareRevisions, firstWholeWindow, type SettledEvidence } from './settled-window.ts';

const deployments = [
	{ revision: 'aaa', liveFrom: '2030-03-01T14:00:00Z' },
	{ revision: 'bbb', liveFrom: '2030-03-04T08:12:00Z' },
	{ revision: 'ccc', liveFrom: '2030-03-05T10:00:00Z' },
	{ revision: 'ddd', liveFrom: '2030-03-05T20:00:00Z' },
];

const read = (
	day: string,
	readAt: string,
	extra: Partial<{ wholeInvocations: boolean; storageLine: boolean }> = {},
) => ({
	day,
	readAt,
	wholeInvocations: true,
	storageLine: true,
	...extra,
});

describe('settled billing windows', () => {
	it('settles a whole day on one revision read a day after it closed', () => {
		expect(classifyWindow(read('2030-03-02', '2030-03-04T07:30:00Z'), deployments)).toMatchObject({
			state: 'settled',
			revisions: ['aaa'],
		});
	});

	it('treats an early read, fractional invocations or a missing storage line as partial', () => {
		expect(classifyWindow(read('2030-03-02', '2030-03-03T08:10:00Z'), deployments).state).toBe('partial');
		expect(
			classifyWindow(read('2030-03-02', '2030-03-05T00:00:00Z', { wholeInvocations: false }), deployments).reason,
		).toBe('fractional invocations');
		expect(classifyWindow(read('2030-03-02', '2030-03-05T00:00:00Z', { storageLine: false }), deployments).reason).toBe(
			'no storage line',
		);
	});

	it('calls a day mixed when a release lands inside it, even twelve minutes in', () => {
		expect(classifyWindow(read('2030-03-01', '2030-03-04T00:00:00Z'), deployments).state).toBe('mixed');
		expect(classifyWindow(read('2030-03-04', '2030-03-07T00:00:00Z'), deployments)).toMatchObject({
			state: 'mixed',
			revisions: ['aaa', 'bbb'],
		});
	});

	it('starts a revision’s first whole day at the next close, or never when it was replaced within it', () => {
		expect(new Date(firstWholeWindow('bbb', deployments.slice(0, 2)) ?? 0).toISOString()).toBe(
			'2030-03-05T08:00:00.000Z',
		);
		expect(firstWholeWindow('bbb', deployments)).toBeNull();
		expect(firstWholeWindow('ccc', deployments)).toBeNull();
		expect(new Date(firstWholeWindow('ddd', deployments) ?? 0).toISOString()).toBe('2030-03-06T08:00:00.000Z');
	});

	it('compares only settled days and otherwise names the gap and the earliest valid read', () => {
		const evidence: SettledEvidence = {
			deployments: deployments.slice(0, 2),
			windows: [read('2030-03-02', '2030-03-04T07:30:00Z'), read('2030-03-04', '2030-03-05T07:00:00Z')],
		};
		const pending = compareRevisions('aaa', 'bbb', evidence, '2030-03-05T09:00:00Z');
		expect(pending.comparable).toBe(false);
		expect(pending.settled).toEqual({ aaa: ['2030-03-02'], bbb: [] });
		expect(pending.gaps).toEqual([
			expect.objectContaining({ revision: 'bbb', earliestRead: '2030-03-07T07:00:00.000Z' }),
		]);
		const later = compareRevisions(
			'aaa',
			'bbb',
			{ ...evidence, windows: [...evidence.windows, read('2030-03-05', '2030-03-07T07:00:00Z')] },
			'2030-03-07T08:00:00Z',
		);
		expect(later).toMatchObject({ comparable: true, settled: { aaa: ['2030-03-02'], bbb: ['2030-03-05'] } });
	});

	it('says a revision that never held a whole day cannot be compared', () => {
		const result = compareRevisions('bbb', 'ccc', { deployments, windows: [] }, '2030-03-08T00:00:00Z');
		expect(result.gaps.find((gap) => gap.revision === 'ccc')).toMatchObject({ earliestRead: null });
	});
});
