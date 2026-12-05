import { describe, expect, it } from 'vitest';
import { cubeFaces, cubeMarkup } from './lit-cube-geometry.ts';

describe('lit cube geometry', () => {
	it('shows one face head on and three at an angle, far first', () => {
		expect(cubeFaces(0, 0, 0).map((face) => face.name)).toEqual(['front']);
		const faces = cubeFaces(35, 20, 45);
		expect(faces).toHaveLength(3);
		for (let index = 1; index < faces.length; index++)
			expect(faces[index - 1].depth).toBeLessThanOrEqual(faces[index].depth);
	});

	it('keeps every corner inside the picture and every light in range', () => {
		for (const yaw of [-180, -90, 0, 45, 180]) {
			for (const pitch of [-60, 0, 60]) {
				for (const face of cubeFaces(yaw, pitch, 120)) {
					expect(face.light).toBeGreaterThanOrEqual(0.3);
					expect(face.light).toBeLessThanOrEqual(1);
					for (const [x, y] of face.points) {
						expect(Math.abs(x)).toBeLessThanOrEqual(1);
						expect(Math.abs(y)).toBeLessThanOrEqual(1);
					}
				}
			}
		}
	});

	it('is deterministic, so WebGL and SVG draw the same faces', () => {
		expect(cubeFaces(10, -15, 200)).toEqual(cubeFaces(10, -15, 200));
		expect(cubeMarkup(cubeFaces(35, 20, 45), () => 'red').match(/<polygon/g)).toHaveLength(3);
	});
});
