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

	it('holds a drawing loop off while out of view and resumes the same loop on release', () => {
		const { renderer, active, step } = fakeRenderer();
		const sleep = sleepWhenStill(renderer);
		let draws = 0;
		renderer.setAnimationLoop(() => {
			draws++;
			renderer.info.render.frame++;
		});
		step(5);
		sleep.hold(true);
		expect(active()).toBeNull();
		sleep.wake();
		expect(active()).toBeNull();
		sleep.hold(false);
		step(3);
		expect(draws).toBe(8);
		expect(sleep.asleep).toBe(false);
	});

	it('draws what was asked for while held once released, even after falling asleep', async () => {
		const { renderer, step } = fakeRenderer();
		const sleep = sleepWhenStill(renderer, 2);
		let pending = false;
		let draws = 0;
		renderer.setAnimationLoop(() => {
			if (!pending) return;
			pending = false;
			draws++;
			renderer.info.render.frame++;
		});
		step(2);
		await Promise.resolve();
		sleep.hold(true);
		pending = true;
		sleep.wake();
		sleep.hold(false);
		step(1);
		expect(draws).toBe(1);
	});

	it('keeps no loop once the renderer is disposed, so no wake or release restarts it', async () => {
		const { renderer, active, step } = fakeRenderer();
		let disposals = 0;
		renderer.dispose = () => {
			disposals++;
		};
		const sleep = sleepWhenStill(renderer);
		renderer.setAnimationLoop(() => {
			renderer.info.render.frame++;
		});
		step(2);
		const dispose = renderer.dispose;
		dispose();
		expect(disposals).toBe(1);
		expect(active()).toBeNull();
		sleep.wake();
		sleep.hold(true);
		sleep.hold(false);
		await Promise.resolve();
		expect(active()).toBeNull();
	});
});
