import { Material, PerspectiveCamera } from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { answerDocumentAsRoot } from './release-canvas';

type Release = typeof import('./release-canvas');
type Renderer = Parameters<Release['releaseOnDispose']>[0];

const material = new Material();

function fakeRenderer(events: string[], name: string, uniforms?: object) {
	const draw = vi.fn();
	const renderer = {
		renderBufferDirect: draw,
		properties: { get: () => ({ uniforms }) },
		dispose: () => events.push(`${name} disposed`),
		forceContextLoss: () => events.push(`${name} context released`),
	} as unknown as Renderer;
	const picture = () =>
		renderer.renderBufferDirect(
			...([null, null, null, material, null, null] as unknown as Parameters<Renderer['renderBufferDirect']>),
		);
	return { renderer, draw, picture };
}

describe('releaseOnDispose', () => {
	let releaseOnDispose: Release['releaseOnDispose'];

	beforeEach(async () => {
		vi.resetModules();
		({ releaseOnDispose } = await import('./release-canvas'));
	});

	it('gives the GPU context back once three has let go of it', () => {
		const events: string[] = [];
		const { renderer } = fakeRenderer(events, 'viewer');
		releaseOnDispose(renderer);
		const { dispose } = renderer;
		dispose();
		expect(events).toEqual(['viewer disposed', 'viewer context released']);
	});

	it('frees the lookup texture three shares between renderers, whichever canvas drew it', () => {
		const events: string[] = [];
		const lookup = { dispose: () => events.push('lookup freed') };
		const card = fakeRenderer(events, 'card', { dfgLUT: { value: lookup } });
		const viewer = fakeRenderer(events, 'viewer');
		releaseOnDispose(card.renderer);
		card.picture();
		releaseOnDispose(viewer.renderer);
		viewer.renderer.dispose();
		expect(events).toEqual(['lookup freed', 'viewer disposed', 'viewer context released']);
	});

	it('watches draws only until the lookup is known, and draws every one', () => {
		const { renderer, draw, picture } = fakeRenderer([], 'card', { dfgLUT: { value: { dispose: () => {} } } });
		releaseOnDispose(renderer);
		picture();
		expect(renderer.renderBufferDirect).toBe(draw);
		picture();
		expect(draw).toHaveBeenCalledTimes(2);
	});
});

class CanvasFrame extends EventTarget {
	style = {};
	attached = true;
	constructor(readonly ownerDocument: EventTarget) {
		super();
	}
	getRootNode() {
		return this.attached ? this.ownerDocument : this;
	}
}

function keyListenerLeft(prepare: (frame: HTMLElement) => void) {
	const page = new EventTarget();
	const listening = new Set<string>();
	vi.spyOn(page, 'addEventListener').mockImplementation((type) => void listening.add(type));
	vi.spyOn(page, 'removeEventListener').mockImplementation((type) => void listening.delete(type));
	const frame = new CanvasFrame(page);
	prepare(frame as unknown as HTMLElement);
	const controls = new OrbitControls(new PerspectiveCamera(), frame as unknown as HTMLElement);
	frame.attached = false;
	controls.dispose();
	return listening.has('keydown');
}

describe('answerDocumentAsRoot', () => {
	it('lets OrbitControls take their key listener off the document after the canvas has left it', () => {
		expect(keyListenerLeft(answerDocumentAsRoot)).toBe(false);
	});

	it('is still needed: without it three leaves the listener behind', () => {
		expect(keyListenerLeft(() => {})).toBe(true);
	});
});
