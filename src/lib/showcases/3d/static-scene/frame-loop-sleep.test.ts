import { describe, expect, it } from 'vitest';
import { type LoopedRenderer, sleepWhenStill } from './frame-loop-sleep.ts';

type Callback = Parameters<LoopedRenderer['setAnimationLoop']>[0];

function fakeRenderer() {
	const calls: Callback[] = [];
	const renderer: LoopedRenderer = {
		setAnimationLoop: (callback) => {
			calls.push(callback);
		},
		info: { render: { frame: 0 } },
	};
	const active = () => calls.at(-1) ?? null;
	const step = (times = 1) => {
		for (let at = 0; at < times; at++) active()?.(at * 16);
	};
	return { renderer, calls, active, step };
}

describe('sleepWhenStill', () => {
	it('runs the canvas loop while frames draw and stops it after enough still ones, once the frame is over', async () => {
		const { renderer, active, step } = fakeRenderer();
		const sleep = sleepWhenStill(renderer, 3);
		let drawing = true;
		renderer.setAnimationLoop(() => {
			if (drawing) renderer.info.render.frame++;
		});
		expect(sleep.asleep).toBe(false);
		step(10);
		expect(sleep.asleep).toBe(false);
		drawing = false;
		step(2);
		expect(sleep.asleep).toBe(false);
		step(1);
		expect(sleep.asleep).toBe(true);
		expect(active()).not.toBeNull();
		await Promise.resolve();
		expect(active()).toBeNull();
	});

	it('wakes into the same loop, and a wake while running only restarts the count', async () => {
		const { renderer, calls, active, step } = fakeRenderer();
		const sleep = sleepWhenStill(renderer, 2);
		let ticks = 0;
		renderer.setAnimationLoop(() => {
			ticks++;
		});
		step(1);
		sleep.wake();
		step(1);
		expect(sleep.asleep).toBe(false);
		step(1);
		expect(sleep.asleep).toBe(true);
		await Promise.resolve();
		const installs = calls.filter(Boolean).length;
		sleep.wake();
		sleep.wake();
		expect(calls.filter(Boolean).length).toBe(installs + 1);
		step(1);
		expect(ticks).toBe(4);
		expect(active()).not.toBeNull();
	});

	it('keeps running when woken before the stop lands', async () => {
		const { renderer, active, step } = fakeRenderer();
		const sleep = sleepWhenStill(renderer, 1);
		renderer.setAnimationLoop(() => {});
		step(1);
		sleep.wake();
		await Promise.resolve();
		expect(sleep.asleep).toBe(false);
		expect(active()).not.toBeNull();
	});

	it('stays asleep when the owner clears the loop, and a wake then does nothing', () => {
		const { renderer, active } = fakeRenderer();
		const sleep = sleepWhenStill(renderer);
		renderer.setAnimationLoop(() => {});
		renderer.setAnimationLoop(null);
		sleep.wake();
		expect(sleep.asleep).toBe(true);
		expect(active()).toBeNull();
	});
});
