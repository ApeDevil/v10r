import type { AssuranceCopy } from '../page-copy.ts';
import type { ClaimStatus } from './teaching-figures.ts';

export const STATUS_MARK: Record<ClaimStatus, string> = {
	verified: '●',
	partial: '◐',
	unassessed: '○',
	stale: '◌',
	failing: '✕',
	na: '–',
	unknown: '?',
};

export const STATUS_COPY: Record<ClaimStatus, keyof AssuranceCopy> = {
	verified: 'stVerified',
	partial: 'stPartial',
	unassessed: 'stUnassessed',
	stale: 'stStale',
	failing: 'stFailing',
	na: 'stNa',
	unknown: 'stUnknown',
};
