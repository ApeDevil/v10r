import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import type { BreakEvenPoint, CacheCondition, NetworkProfile } from './matrix.ts';

export interface RunEnvironment {
	sha: string;
	chromium: string;
	runtime: string;
	os: string;
	cpu: string;
	cores: number;
	seed: number;
}

export interface TrialRecord {
	pointId: string;
	point: BreakEvenPoint;
	series: string;
	profile: NetworkProfile;
	cache: CacheCondition;
	strategy: string;
	trial: number;
	order: number;
	valid: boolean;
	problems: string[];
	readyMs: number;
	initialTransfer: number;
	totalTransfer: number;
	totalDecoded: number;
	networkRequests: number;
	reusedRequests: number;
	serverBodyBytes: number;
	serverRequests: number;
	serverNotModified: number;
	firstUseMs: number[];
	firstUseSum: number;
	firstUseMax: number;
	repeatMedianMs: number;
	recreateCount: number;
	recreateMs: number;
	stepSumMs: number;
	sessionWaitMs: number;
	idleTicks: number;
	idleTaskMs: number;
	activeAtEnd: number;
	retainedAtEnd: number;
	imports: number;
	prefetched: number;
	disposed: number;
	loaderMs: number;
	heapMb: number;
	runtimeBytes: number;
	digest: number;
	steps: number;
	loadStart: number;
	loadEnd: number;
	wallMs: number;
	environment: RunEnvironment;
}

export interface SkippedPoint {
	pointId: string;
	series: string;
	profile: NetworkProfile;
	cache: CacheCondition;
	skipped: string;
	environment: RunEnvironment;
}

export interface RunLog {
	trials: TrialRecord[];
	skipped: SkippedPoint[];
}

export function readRunLog(...paths: string[]): RunLog {
	const log: RunLog = { trials: [], skipped: [] };
	for (const path of paths)
		for (const line of (path.endsWith('.gz') ? gunzipSync(readFileSync(path)) : readFileSync(path))
			.toString('utf8')
			.split('\n')) {
			if (!line.trim()) continue;
			const entry = JSON.parse(line) as TrialRecord | SkippedPoint;
			if ('skipped' in entry) log.skipped.push(entry);
			else log.trials.push(entry);
		}
	return log;
}

export function readTrials(path: string): TrialRecord[] {
	return readRunLog(path).trials;
}
