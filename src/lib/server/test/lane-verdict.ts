export interface OptionalLane {
	name: string;
	files: string;
	command: string;
}

export interface LaneRun {
	files: { path: string; tests: { name: string; state: 'passed' | 'failed' | 'skipped' | 'pending' }[] }[];
	/** Paths the caller asked for; one that matched no file proves nothing. */
	unmatchedPaths: string[];
	/** A `-t` pattern skips the other tests on purpose. */
	isFilteredByName: boolean;
}

export type LaneVerdict = { outcome: 'absent' | 'skipped' | 'executed'; isProof: boolean; summary: string };

export const counted = (count: number, noun: string) => `${count} ${noun}${count === 1 ? '' : 's'}`;

/** Whether an asked-for run executed what it was asked for. Whether those tests passed is the runner's answer. */
export function laneVerdict({ files, unmatchedPaths, isFilteredByName }: LaneRun): LaneVerdict {
	const tests = files.flatMap((file) => file.tests.map((test) => ({ ...test, name: `${file.path} > ${test.name}` })));
	const unexecuted = tests.filter((test) => test.state === 'skipped' || test.state === 'pending');
	const executed = tests.length - unexecuted.length;
	const missing = unmatchedPaths.length > 0 ? `; no test file matches ${unmatchedPaths.join(', ')}` : '';

	if (tests.length === 0) return { outcome: 'absent', isProof: false, summary: `ABSENT, no test ran${missing}` };
	if (executed === 0) {
		return {
			outcome: 'skipped',
			isProof: false,
			summary: `SKIPPED, none of ${counted(tests.length, 'test')} ran${missing}`,
		};
	}
	const reach = `EXECUTED, ${counted(executed, 'test')} ran in ${counted(files.length, 'file')}`;
	if (unexecuted.length === 0) return { outcome: 'executed', isProof: !missing, summary: `${reach}${missing}` };
	if (isFilteredByName) {
		return {
			outcome: 'executed',
			isProof: !missing,
			summary: `${reach}, ${unexecuted.length} left out by name${missing}`,
		};
	}
	const names = unexecuted.map((test) => `\n    ${test.name}`).join('');
	return {
		outcome: 'executed',
		isProof: false,
		summary: `${reach}, but ${unexecuted.length} SKIPPED${missing}:${names}`,
	};
}
