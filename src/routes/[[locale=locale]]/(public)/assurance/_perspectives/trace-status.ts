import type { AssuranceCopy } from '../page-copy.ts';
import type { TraceStatus } from './teaching-figures.ts';

export const STATUS_MARK: Record<TraceStatus, string> = {
	verified: '●',
	partial: '◐',
	unassessed: '○',
	stale: '◌',
	failing: '✕',
	na: '–',
	unknown: '?',
};

export const STATUS_COPY: Record<TraceStatus, keyof AssuranceCopy> = {
	verified: 'stVerified',
	partial: 'stPartial',
	unassessed: 'stUnassessed',
	stale: 'stStale',
	failing: 'stFailing',
	na: 'stNa',
	unknown: 'stUnknown',
};
