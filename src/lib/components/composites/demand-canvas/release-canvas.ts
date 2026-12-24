import type { WebGLRenderer } from 'three';

/** The parts of three's renderer a release needs. */
export interface ReleasableRenderer {
	renderBufferDirect: WebGLRenderer['renderBufferDirect'];
	properties: Pick<WebGLRenderer['properties'], 'get'>;
	dispose(): void;
	forceContextLoss(): void;
}

interface SharedLookup {
	dispose(): void;
}

/**
 * Workaround for https://github.com/mrdoob/three.js before r187: physically based materials sample
 * one lookup texture held by the three module, and every renderer that drew one stays registered on
 * it, so a disposed renderer is never collected. Remove with three >= 0.187.
 */
let sharedLookup: SharedLookup | undefined;

function noteSharedLookup(renderer: ReleasableRenderer) {
	if (sharedLookup) return;
	const draw = renderer.renderBufferDirect;
	renderer.renderBufferDirect = (...call) => {
		draw(...call);
		const drawn = renderer.properties.get(call[3]) as { uniforms?: { dfgLUT?: { value?: SharedLookup | null } } };
		sharedLookup ??= drawn.uniforms?.dfgLUT?.value ?? undefined;
		if (sharedLookup) renderer.renderBufferDirect = draw;
	};
}

/**
 * Gives the GPU context back when the renderer is disposed. three keeps the context, and the
 * browser frees it only when it collects the canvas; until then a page that opens one canvas after
 * another reaches the browser's limit, which takes the context of its oldest visible canvas.
 */
export function releaseOnDispose<Renderer extends ReleasableRenderer>(renderer: Renderer): Renderer {
	noteSharedLookup(renderer);
	const dispose = renderer.dispose;
	renderer.dispose = () => {
		// Other canvases upload the lookup again with their next frame.
		sharedLookup?.dispose();
		dispose.call(renderer);
		renderer.forceContextLoss();
	};
	return renderer;
}

/**
 * Workaround for three's OrbitControls before r187: they listen for keys on the document and look it
 * up again, through the element's root, to stop. By then the canvas is off the page and its root is
 * itself, so the document would keep every closed canvas. Remove with three >= 0.187.
 */
export function answerDocumentAsRoot(element: Pick<HTMLElement, 'getRootNode' | 'ownerDocument'>) {
	element.getRootNode = () => element.ownerDocument;
}
