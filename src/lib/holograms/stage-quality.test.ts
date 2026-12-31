import { describe, expect, it } from 'vitest';
import { easierThan, PictureWatch } from './stage-quality.ts';

const play = (watch: PictureWatch, gap: number, pictures: number, planned: number) => {
	let asked = false;
	for (let i = 0; i < pictures; i++) asked = watch.late(i * gap, planned) || asked;
	return asked;
};

describe('easierThan', () => {
	it('gives way step by step and stops at the lightest', () => {
		expect(easierThan('full')).toBe('lean');
		expect(easierThan('lean')).toBe('light');
		expect(easierThan('light')).toBe('light');
	});
});

describe('PictureWatch', () => {
	it('stays quiet while pictures come on time', () => {
		expect(play(new PictureWatch(), 17, 200, 16.7)).toBe(false);
	});
	it('asks for less when most pictures are late', () => {
		expect(play(new PictureWatch(), 40, 40, 16.7)).toBe(true);
	});
	it('does not count a pause as a slow picture', () => {
		const watch = new PictureWatch();
		for (let i = 0; i < 60; i++) {
			expect(watch.late(i * 5000, 16.7)).toBe(false);
			watch.pause();
		}
	});
});
