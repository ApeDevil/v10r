/**
 * Splits a Chrome trace into the renderer's main frames and says, per frame, which stage the time went to.
 * A frame runs from one `ProxyMain::BeginMainFrame` to the next, so work queued behind it counts too.
 */
export interface TraceEvent {
	name: string;
	ph: string;
	pid: number;
	tid: number;
	/** Microseconds. */
	ts: number;
	dur?: number;
	args?: Record<string, unknown>;
}

export const TRACE_CATEGORIES = [
	'-*',
	'devtools.timeline',
	'disabled-by-default-devtools.timeline',
	'blink.user_timing',
	'blink',
	'cc',
	'viz',
	'gpu',
	'v8',
];

/** Marks the page writes at the start of each animation frame. */
export const FRAME_MARK = { moving: 'spatial-frame:moving', still: 'spatial-frame:still' } as const;

export const MAIN_STAGES = ['script', 'gc', 'style', 'layout', 'paint', 'commit', 'other'] as const;
export type MainStage = (typeof MAIN_STAGES)[number];

const STAGE_OF: Record<string, MainStage> = {
	'PageAnimator::serviceScriptedAnimations': 'script',
	FireAnimationFrame: 'script',
	FunctionCall: 'script',
	EvaluateScript: 'script',
	TimerFire: 'script',
	RunMicrotasks: 'script',
	EventDispatch: 'script',
	'v8.callFunction': 'script',
	MinorGC: 'gc',
	MajorGC: 'gc',
	UpdateLayoutTree: 'style',
	Layout: 'layout',
	PrePaint: 'paint',
	Paint: 'paint',
	Layerize: 'paint',
	UpdateLayer: 'paint',
	'PaintArtifactCompositor::Update': 'paint',
	Commit: 'commit',
	'ProxyMain::BeginMainFrame::commit': 'commit',
};
const RASTER = 'RasterTask';
const DISPLAY = 'Display::DrawAndSwap';
const GPU_COMMANDS = 'CommandBuffer::Flush';
const FRAME_START = 'ProxyMain::BeginMainFrame';

export interface TracedFrame {
	moving: boolean;
	/** Milliseconds from this frame's start to the next one's. */
	interval: number;
	main: Record<MainStage, number>;
	mainTotal: number;
	/** Thread time of the raster workers, not wall time: several may run at once. */
	raster: number;
	/** Putting the finished layers on screen, in the display process. */
	display: number;
	/** Commands a WebGL canvas sent, run by the GPU process: on a software rasteriser this is a CPU. */
	gpuCommands: number;
}

const slices = (events: readonly TraceEvent[]) =>
	events
		.filter((event) => event.ph === 'X' && event.dur !== undefined)
		.sort((a, b) => a.ts - b.ts || (b.dur ?? 0) - (a.dur ?? 0));

/** The main thread's time as non-overlapping pieces, each owned by the innermost slice that names a stage. */
export function stagePieces(events: readonly TraceEvent[]): { stage: MainStage; from: number; to: number }[] {
	const pieces: { stage: MainStage; from: number; to: number }[] = [];
	const open: { stage: MainStage; end: number }[] = [];
	let reached = 0;
	const spend = (until: number) => {
		const owner = open.at(-1);
		if (owner && until > reached) pieces.push({ stage: owner.stage, from: reached, to: until });
		reached = Math.max(reached, until);
	};
	const closeUntil = (time: number) => {
		for (let last = open.at(-1); last && last.end <= time; last = open.at(-1)) {
			spend(last.end);
			open.pop();
		}
	};
	for (const event of slices(events)) {
		closeUntil(event.ts);
		spend(event.ts);
		reached = Math.max(reached, event.ts);
		const around = open.at(-1);
		open.push({
			stage: STAGE_OF[event.name] ?? around?.stage ?? 'other',
			end: Math.min(event.ts + (event.dur ?? 0), around?.end ?? Number.POSITIVE_INFINITY),
		});
	}
	closeUntil(Number.POSITIVE_INFINITY);
	return pieces;
}

const noTime = (): Record<MainStage, number> => ({
	script: 0,
	gc: 0,
	style: 0,
	layout: 0,
	paint: 0,
	commit: 0,
	other: 0,
});

/** The page's main thread is the one that wrote the frame marks. */
export function framesOf(events: readonly TraceEvent[]): TracedFrame[] {
	const isMark = (event: TraceEvent) => event.name === FRAME_MARK.moving || event.name === FRAME_MARK.still;
	const first = events.find(isMark);
	if (!first) return [];
	const onMain = events.filter((event) => event.pid === first.pid && event.tid === first.tid);
	const marks = onMain.filter(isMark);
	const starts = slices(onMain)
		.filter((event) => event.name === FRAME_START)
		.map((event) => event.ts);
	const frames: TracedFrame[] = starts.slice(0, -1).map((start, index) => ({
		moving: false,
		interval: (starts[index + 1] - start) / 1000,
		main: noTime(),
		mainTotal: 0,
		raster: 0,
		display: 0,
		gpuCommands: 0,
	}));
	const frameAt = (time: number) => {
		let [low, high] = [0, starts.length];
		while (low < high) {
			const middle = (low + high) >> 1;
			if (starts[middle] <= time) low = middle + 1;
			else high = middle;
		}
		return low - 1;
	};
	const marked = new Set<number>();
	for (const mark of marks) {
		const at = frameAt(mark.ts);
		if (!frames[at]) continue;
		marked.add(at);
		if (mark.name === FRAME_MARK.moving) frames[at].moving = true;
	}
	for (const { stage, from, to } of stagePieces(onMain)) {
		for (let at = Math.max(0, frameAt(from)); at < frames.length && starts[at] < to; at++) {
			const inside = (Math.min(to, starts[at + 1]) - Math.max(from, starts[at])) / 1000;
			if (inside <= 0) continue;
			frames[at].main[stage] += inside;
			frames[at].mainTotal += inside;
		}
	}
	const elsewhere = { [RASTER]: 'raster', [DISPLAY]: 'display', [GPU_COMMANDS]: 'gpuCommands' } as const;
	for (const event of events) {
		if (event.ph !== 'X' || !(event.name in elsewhere)) continue;
		if (event.name === RASTER && event.pid !== first.pid) continue;
		const frame = frames[frameAt(event.ts)];
		if (frame) frame[elsewhere[event.name as keyof typeof elsewhere]] += (event.dur ?? 0) / 1000;
	}
	return frames.filter((_, index) => marked.has(index));
}

export const REFRESH_MS = 1000 / 60;

export const percentile = (values: readonly number[], share: number): number => {
	const sorted = [...values].sort((a, b) => a - b);
	return sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * share))] ?? 0;
};

/** Refreshes of a 60 Hz display that passed without a new picture, as a share of all of them. */
export function missedShare(intervals: readonly number[]): number {
	const refreshes = intervals.map((interval) => Math.max(1, Math.round(interval / REFRESH_MS)));
	const all = refreshes.reduce((sum, count) => sum + count, 0);
	return all === 0 ? 0 : (all - refreshes.length) / all;
}
