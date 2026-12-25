import { describe, expect, it } from 'vitest';
import { FRAME_MARK, framesOf, missedShare, percentile, stagePieces, type TraceEvent } from './frame-trace.ts';

const slice = (name: string, fromMs: number, toMs: number, tid = 1, pid = 1): TraceEvent => ({
	name,
	ph: 'X',
	pid,
	tid,
	ts: fromMs * 1000,
	dur: (toMs - fromMs) * 1000,
});
const mark = (name: string, atMs: number): TraceEvent => ({ name, ph: 'I', pid: 1, tid: 1, ts: atMs * 1000 });
const FRAME = 'ProxyMain::BeginMainFrame';

describe('frame trace', () => {
	it('gives each moment of the main thread to the innermost named stage once', () => {
		const pieces = stagePieces([
			slice('RunTask', 0, 20),
			slice('FunctionCall', 2, 12),
			slice('MinorGC', 4, 5),
			slice('UpdateLayoutTree', 12, 16),
			slice('unnamed detail', 13, 14),
		]);
		const spent = (stage: string) =>
			pieces.filter((piece) => piece.stage === stage).reduce((sum, piece) => sum + piece.to - piece.from, 0) / 1000;
		expect({ script: spent('script'), gc: spent('gc'), style: spent('style'), other: spent('other') }).toEqual({
			script: 9,
			gc: 1,
			style: 4,
			other: 6,
		});
	});

	it('splits work that runs over a frame boundary and keeps other threads apart', () => {
		const frames = framesOf([
			slice('RunTask', 0, 10),
			slice(FRAME, 0, 10),
			mark(FRAME_MARK.moving, 1),
			slice('RunTask', 15, 25),
			slice(FRAME, 20, 25),
			mark(FRAME_MARK.still, 21),
			slice('RunTask', 40, 41),
			slice(FRAME, 40, 41),
			slice('RasterTask', 5, 11, 2),
			slice('RasterTask', 5, 11, 2, 9),
			slice('CommandBuffer::Flush', 22, 24, 3, 9),
		]);
		expect(
			frames.map(({ moving, interval, mainTotal, raster, gpuCommands }) => [
				moving,
				interval,
				mainTotal,
				raster,
				gpuCommands,
			]),
		).toEqual([
			[true, 20, 15, 6, 0],
			[false, 20, 5, 0, 2],
		]);
	});

	it('finds nothing in a trace without frame marks', () => {
		expect(framesOf([slice('RunTask', 0, 10), slice(FRAME, 0, 10)])).toEqual([]);
	});

	it('counts the refreshes a slow frame skips', () => {
		expect(missedShare([16.7, 16.6, 16.7])).toBe(0);
		expect(missedShare([16.7, 50])).toBe(0.5);
		expect(missedShare([])).toBe(0);
	});

	it('takes percentiles without reordering its input', () => {
		const values = [3, 1, 2];
		expect([percentile(values, 0.5), percentile(values, 0.95)]).toEqual([2, 3]);
		expect(values).toEqual([3, 1, 2]);
	});
});
