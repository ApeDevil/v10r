import { describe, expect, it, vi } from 'vitest';

const surface = vi.hoisted(() => ({ value: undefined as string | undefined }));
vi.mock('$app/env/private', async (original) => ({
	...(await original<Record<string, unknown>>()),
	get EXPERIENCES_SURFACE() {
		return surface.value;
	},
}));

// app.css arrives empty under the unit runner's CSS handling; the palette itself is tested with the pictures.
vi.mock('#lib/server/experiences/picture-palette.ts', () => ({ pictureTokenColor: () => [0.5, 0.5, 0.5] }));

const { GET: state } = await import('./[experience]/state/+server');
const { GET: picture } = await import('./[experience]/picture.svg/+server');
const { GET: round } = await import('./round/[round]/+server');

type StateEvent = Parameters<typeof state>[0];
const read = (handler: typeof state | typeof picture, experience: string, query = '') =>
	(handler as (event: StateEvent) => ReturnType<typeof state>)({
		params: { experience },
		url: new URL(`https://www.v10r.dev/api/experiences/${experience}/x${query}`),
		getClientAddress: () => '203.0.113.7',
	} as unknown as StateEvent);

describe('/api/experiences/<id>/state', () => {
	it('answers every reference experience at its initial state, cacheable and open to any origin', async () => {
		for (const id of [
			'static-image',
			'pipe-specification',
			'heat-flow-calculator',
			'glyph-turntable',
			'lit-cube',
			'product-browser',
		]) {
			const res = await read(state, id);
			expect(res.status, id).toBe(200);
			expect(res.headers.get('cache-control')).toContain('s-maxage');
			expect(res.headers.get('access-control-allow-origin')).toBe('*');
			const body = await res.json();
			expect(body.experience.id).toBe(id);
			expect(body.description.length).toBeGreaterThan(0);
		}
	});

	it('names what it could not use and shows the fallback state', async () => {
		const body = await (await read(state, 'heat-flow-calculator', '?flow=hot&output=12')).json();
		expect(body.state.output).toBe(12);
		expect(body.issues[0].field).toBe('flow');
	});

	it('refuses an unknown experience, an unknown class and an over-long query with JSON', async () => {
		const unknown = await read(state, 'nope');
		expect(unknown.status).toBe(404);
		expect((await unknown.json()).error.code).toBe('not_found');
		const badClass = await read(state, 'product-browser', '?class=heat-pump/fusion');
		expect(badClass.status).toBe(400);
		expect((await badClass.json()).issues[0].field).toBe('classId');
		const long = await read(state, 'lit-cube', `?yaw=${'1'.repeat(3000)}`);
		expect(long.status).toBe(414);
	});

	it('is withdrawn when the surface is off', async () => {
		surface.value = 'off';
		const res = await read(state, 'lit-cube');
		surface.value = undefined;
		expect(res.status).toBe(404);
	});
});

describe('/api/experiences/<id>/picture.svg', () => {
	it('draws the experiences that have a picture, under a CSP that runs nothing', async () => {
		for (const id of ['static-image', 'glyph-turntable', 'lit-cube', 'product-browser']) {
			const res = await read(picture, id);
			expect(res.status, id).toBe(200);
			expect(res.headers.get('content-type')).toContain('image/svg+xml');
			expect(res.headers.get('content-security-policy')).toContain("default-src 'none'");
			const svg = await res.text();
			expect(svg.startsWith('<svg')).toBe(true);
			expect(svg).not.toMatch(/var\(--|<script/);
		}
	});

	it('has no picture for the form and the calculator', async () => {
		expect((await read(picture, 'pipe-specification')).status).toBe(404);
		expect((await read(picture, 'heat-flow-calculator')).status).toBe(404);
	});
});

describe('/api/experiences/round/<round>', () => {
	type RoundEvent = Parameters<typeof round>[0];
	const pin = (value: string, back: string | null) => {
		const cookies = { set: vi.fn(), delete: vi.fn() };
		const url = new URL(
			`https://www.v10r.dev/api/experiences/round/${value}${back === null ? '' : `?return=${encodeURIComponent(back)}`}`,
		);
		try {
			const answer = round({ params: { round: value }, url, cookies } as unknown as RoundEvent) as Response;
			return { answer, thrown: undefined, cookies };
		} catch (thrown) {
			return { answer: undefined, thrown: thrown as { status: number; location?: string }, cookies };
		}
	};

	it('pins a round as a session cookie and returns to a site path', () => {
		const { thrown, cookies } = pin('r2', '/showcases/experiences/lit-cube?yaw=10');
		expect(thrown).toMatchObject({ status: 303, location: '/showcases/experiences/lit-cube?yaw=10' });
		expect(cookies.set).toHaveBeenCalledWith(
			'v10r_experience_round',
			'r2',
			expect.objectContaining({ httpOnly: true, path: '/' }),
		);
		expect(cookies.set.mock.calls[0][2]).not.toHaveProperty('maxAge');
	});

	it('clears the pin', () => {
		const { thrown, cookies } = pin('clear', null);
		expect(thrown).toMatchObject({ status: 303, location: '/showcases/experiences' });
		expect(cookies.delete).toHaveBeenCalled();
	});

	it('never redirects off the site', () => {
		for (const back of ['//evil.example/x', 'https://evil.example', '/\\evil.example', 'javascript:alert(1)']) {
			expect(pin('r1', back).thrown?.location, back).toBe('/showcases/experiences');
		}
	});

	it('refuses an unknown round with the API error envelope and pins nothing', async () => {
		const { answer, cookies } = pin('r9', '/');
		expect(answer?.status).toBe(400);
		expect(await answer?.json()).toMatchObject({ error: { code: 'unknown_round' } });
		expect(cookies.set).not.toHaveBeenCalled();
	});
});
