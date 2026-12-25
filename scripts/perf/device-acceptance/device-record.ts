export const FRAME_TARGET_MS = 1000 / 60;
export const MISSED_FRAME_MS = FRAME_TARGET_MS * 1.5;
export const MISSED_FRAMES_ALLOWED = 0.05;

export const SCENE_NAMES = [
	'unfold-svg',
	'unfold-webgl',
	'unfold-svg-reduced-motion',
	'narrative-svg',
	'narrative-svg-reduced-motion',
] as const;
export type AcceptanceScene = (typeof SCENE_NAMES)[number];

export const CHECK_NAMES = [
	'screen-reader-names-links',
	'screen-reader-announces-arrival',
	'text-at-200-percent',
	'scroll-from-a-glyph',
	'readable-in-daylight',
	'readable-in-grayscale',
	'returns-from-background',
	'rotation',
] as const;
export type CheckName = (typeof CHECK_NAMES)[number];

export type Hardware = 'simulated' | 'android' | 'unconfirmed';

export interface StatedFacts {
	device: string | null;
	operatingSystem: string | null;
	revision: string | null;
	refreshRateSettingHz: number | null;
	powerSource: 'battery' | 'charging' | null;
	powerSaver: boolean | null;
	thermalStatusBefore: string | null;
	thermalStatusAfter: string | null;
	brightnessPercent: number | null;
}

export interface ReadFacts {
	hardware: Hardware;
	browser: string;
	model: string | null;
	platformVersion: string | null;
	appVersion: string | null;
	screen: { width: number; height: number; pixelRatio: number };
	cores: number;
	memoryGb: number | null;
	webglRenderer: string | null;
	drawingChosen: 'svg' | 'webgl';
}

export interface SceneResult {
	capturedAt: string;
	runs: number;
	frames: number;
	displayHz: number;
	battery: { percent: number; charging: boolean } | null;
	busyP50: number;
	busyP95: number;
	busyP50PerRun: number[];
	intervalP50: number;
	intervalP95: number;
	overTargetShare: number;
	missedShare: number;
}

export interface FallbackResult {
	drawingAfterLoss: string;
	placeKept: boolean;
	stillNavigates: boolean;
}

export interface TraceProvenance {
	file: string;
	sha256: string;
	bytes: number;
	scene: AcceptanceScene;
	capturedAt: string;
	browser: string;
	hardware: Hardware;
	framesDrawn: number;
	framesDropped: number;
	gpuBusyMs: number | null;
}

export interface DeviceRecord {
	stated: StatedFacts;
	read: ReadFacts | null;
	scenes: Record<AcceptanceScene, SceneResult | 'unavailable' | null>;
	fallback: FallbackResult | 'unavailable' | null;
	trace: TraceProvenance | null;
	checks: Record<CheckName, 'pass' | 'fail' | null>;
}

export type Acceptance = 'rehearsal' | 'incomplete' | 'not accepted' | 'accepted';

export interface Judgement {
	verdict: Acceptance;
	missing: string[];
	failed: string[];
}

export const unmeasuredRecord = (): DeviceRecord => ({
	stated: {
		device: null,
		operatingSystem: null,
		revision: null,
		refreshRateSettingHz: null,
		powerSource: null,
		powerSaver: null,
		thermalStatusBefore: null,
		thermalStatusAfter: null,
		brightnessPercent: null,
	},
	read: null,
	scenes: Object.fromEntries(SCENE_NAMES.map((name) => [name, null])) as DeviceRecord['scenes'],
	fallback: null,
	trace: null,
	checks: Object.fromEntries(CHECK_NAMES.map((name) => [name, null])) as DeviceRecord['checks'],
});

export const meetsFrameTarget = (scene: SceneResult) =>
	scene.busyP95 <= FRAME_TARGET_MS && scene.missedShare <= MISSED_FRAMES_ALLOWED;

const isSoftware = (renderer: string | null) => renderer !== null && /swiftshader|llvmpipe|software/i.test(renderer);

function missingFrom(record: DeviceRecord): string[] {
	const missing = [
		...Object.entries(record.stated)
			.filter(([, value]) => value === null)
			.map(([name]) => `stated.${name}`),
		...SCENE_NAMES.filter((name) => record.scenes[name] === null).map((name) => `scenes.${name}`),
		...CHECK_NAMES.filter((name) => record.checks[name] === null).map((name) => `checks.${name}`),
	];
	if (record.read === null) missing.push('read');
	if (record.fallback === null) missing.push('fallback');
	if (record.trace === null) missing.push('trace');
	return missing;
}

function contradictionsIn({ read, stated, scenes, trace, fallback }: DeviceRecord): string[] {
	if (!read) return [];
	const found: string[] = [];
	if (read.hardware === 'unconfirmed') found.push('read.hardware: the browser did not say it runs on a phone');
	if (isSoftware(read.webglRenderer)) found.push(`read.webglRenderer: ${read.webglRenderer} is not a GPU`);
	if (trace && (trace.browser !== read.browser || trace.hardware !== read.hardware))
		found.push('trace: recorded by another browser or device than the scenes');
	if (read.drawingChosen === 'webgl' && scenes['unfold-webgl'] === 'unavailable')
		found.push('scenes.unfold-webgl: the page chooses WebGL here, yet no WebGL run exists');
	if (read.drawingChosen === 'webgl' && fallback === 'unavailable')
		found.push('fallback: the page chooses WebGL here, yet no lost context was tried');
	for (const name of SCENE_NAMES) {
		const scene = scenes[name];
		if (!scene || scene === 'unavailable') continue;
		if (stated.powerSource === 'battery' && scene.battery?.charging)
			found.push(`scenes.${name}: charging while the record says battery`);
		if (stated.refreshRateSettingHz !== null && scene.displayHz > stated.refreshRateSettingHz * 1.1)
			found.push(`scenes.${name}: ${scene.displayHz} Hz seen, above the stated setting`);
	}
	return found;
}

function failuresOf({ read, scenes, fallback, checks }: DeviceRecord): string[] {
	const usual: AcceptanceScene = read?.drawingChosen === 'webgl' ? 'unfold-webgl' : 'unfold-svg';
	const judged: AcceptanceScene[] = [
		usual,
		'narrative-svg',
		'unfold-svg-reduced-motion',
		'narrative-svg-reduced-motion',
	];
	const failed = judged
		.filter((name) => {
			const scene = scenes[name];
			return scene !== null && scene !== 'unavailable' && !meetsFrameTarget(scene);
		})
		.map((name) => `scenes.${name}`);
	if (fallback && fallback !== 'unavailable') {
		const { drawingAfterLoss, placeKept, stillNavigates } = fallback;
		if (drawingAfterLoss !== 'svg' || !placeKept || !stillNavigates) failed.push('fallback');
	}
	return [...failed, ...CHECK_NAMES.filter((name) => checks[name] === 'fail').map((name) => `checks.${name}`)];
}

export function judge(record: DeviceRecord): Judgement {
	const missing = [...missingFrom(record), ...contradictionsIn(record)];
	const failed = failuresOf(record);
	if (record.read?.hardware === 'simulated') return { verdict: 'rehearsal', missing, failed };
	if (missing.length > 0) return { verdict: 'incomplete', missing, failed };
	return { verdict: failed.length > 0 ? 'not accepted' : 'accepted', missing, failed };
}
