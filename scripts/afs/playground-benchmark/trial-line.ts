import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';

export type VariantName = 'eager' | 'adaptive';
export type ArmName = 'E' | 'E2' | 'A';
export type ProtocolProfile = 'N0' | 'N1';
export type ProtocolCacheCondition = 'C0' | 'C1' | 'C2-prime' | 'C2';
export type IdleLength = 'full' | 'short';

export interface ProbeEnvironment {
	sha: string;
	chromium: string;
	playwright: string;
	runtime: string;
	os: string;
	cpu: string;
	cores: number;
	seed: number;
	nodeEnv: string;
}

export interface RecordedRequest {
	path: string;
	kind: string;
	window: string;
	status: number;
	wireBytes: number;
	bodyBytes: number;
	disposition: string;
	cacheControl: string;
}

export interface WorkReading {
	taskMs: number;
	scriptMs: number;
	layouts: number;
	styles: number;
}

export interface ActivationReading extends WorkReading {
	latencyMs: number | null;
	longTasks: number;
	longExcessMs: number;
}

export interface IdleWindowReading extends WorkReading {
	ms: number;
	timersCreated: number | null;
	timerFires: number | null;
	frames: number | null;
	observerCallbacks: number | null;
	serverFiles: number | null;
	serverFunctions: number | null;
}

export interface ServerReading {
	files: number;
	functions: number;
}

export interface TaskRecord {
	moments: Record<string, number>;
	startup: ActivationReading;
	activations: Record<string, ActivationReading>;
	idle: Record<string, IdleWindowReading>;
	closedPanelStacks: string[] | null;
	catalog: {
		aria: string;
		declared: Array<{ id: string; label: string; via: string[] }>;
		toolShownBeforeItsCode: boolean;
	};
	digests: Record<string, string>;
	disposed: { openWork: number | null; workAfterDispose: number; started: number; stopped: number } | null;
	heapKb: number | null;
	server: { session: ServerReading | null };
	skipped: string[];
}

export interface ScriptRun extends TaskRecord {
	condition: ProtocolCacheCondition;
	requests: RecordedRequest[];
	workerRequests: string[];
	supplyCode: Array<{ unit: string; cache: string; bytes: { transfer: number; encoded: number } | null }>;
	events: number;
	problems: string[];
}

export interface TrialLine {
	suite: string;
	environment: ProbeEnvironment;
	group: string;
	arm: ArmName;
	profile: ProtocolProfile;
	viewport: string;
	trial: number;
	order: number;
	loadStart: number;
	loadEnd: number;
	rig: { variant: VariantName; idle: IdleLength; recorder: boolean; inspector: boolean };
	runs: ScriptRun[];
	outcome?: Record<string, unknown>;
	fault: string | null;
}

export function readTrialLines(path: string): TrialLine[] {
	const raw = readFileSync(path);
	const text = path.endsWith('.gz') ? gunzipSync(raw).toString('utf-8') : raw.toString('utf-8');
	return text
		.split('\n')
		.filter(Boolean)
		.map((line) => JSON.parse(line) as TrialLine);
}

export function localOrigin(value: string): string {
	if (!/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(value)) throw new Error('Only a local origin is measured.');
	return value;
}
