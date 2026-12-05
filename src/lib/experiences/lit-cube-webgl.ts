/**
 * The lit cube on WebGL, and the probe that decides whether it can be: a browser-only module,
 * loaded where a canvas exists. It rasterises `cubeFaces` as flat-coloured triangles — the same
 * faces, corners and light as the SVG fallback — so what WebGL adds is the path, not the picture.
 *
 * Nothing here asks the GPU who it is (no `WEBGL_debug_renderer_info`): a portable experience has
 * no business fingerprinting the device it runs on.
 */
import type { CubeFace } from './lit-cube-geometry.ts';

export type RenderingPath = 'webgl2' | 'webgl' | 'svg';

export interface RenderingProbe {
	path: RenderingPath;
	/** Why WebGL is not used, in words; absent when it is. */
	reason?: string;
}

const VERTEX = `attribute vec2 position; attribute vec3 color; varying vec3 tint;
void main() { tint = color; gl_Position = vec4(position, 0.0, 1.0); }`;
const FRAGMENT = `precision mediump float; varying vec3 tint; void main() { gl_FragColor = vec4(tint, 1.0); }`;

type Gl = WebGLRenderingContext | WebGL2RenderingContext;

export interface CubeRenderer {
	probe: RenderingProbe;
	/** Draw faces; `color` gives a face's colour as 0…1 RGB. False when the context is gone. */
	draw(faces: readonly CubeFace[], color: (face: CubeFace) => [number, number, number]): boolean;
	dispose(): void;
}

function compile(gl: Gl, type: number, source: string): WebGLShader | null {
	const shader = gl.createShader(type);
	if (!shader) return null;
	gl.shaderSource(shader, source);
	gl.compileShader(shader);
	return gl.getShaderParameter(shader, gl.COMPILE_STATUS) ? shader : null;
}

/**
 * A renderer on `canvas`: WebGL 2, else WebGL 1, else none (`probe.path === 'svg'`, with the
 * reason). `forceSvg` skips the attempt, so the fallback can be tested where WebGL works.
 */
export function cubeRenderer(canvas: HTMLCanvasElement, forceSvg = false): CubeRenderer {
	const none = (reason: string): CubeRenderer => ({ probe: { path: 'svg', reason }, draw: () => false, dispose() {} });
	if (forceSvg) return none('SVG was asked for.');
	let gl: Gl | null = null;
	let path: RenderingPath = 'webgl2';
	try {
		gl = canvas.getContext('webgl2', { antialias: true, preserveDrawingBuffer: true });
		if (!gl) {
			path = 'webgl';
			gl = canvas.getContext('webgl', { antialias: true, preserveDrawingBuffer: true });
		}
	} catch (error) {
		return none(`Creating a WebGL context threw: ${error instanceof Error ? error.message : String(error)}`);
	}
	if (!gl) return none('This browser or host gives no WebGL context (switched off, blocked or unsupported).');

	const program = gl.createProgram();
	const vertex = compile(gl, gl.VERTEX_SHADER, VERTEX);
	const fragment = compile(gl, gl.FRAGMENT_SHADER, FRAGMENT);
	if (!program || !vertex || !fragment) return none('The WebGL shaders did not compile.');
	gl.attachShader(program, vertex);
	gl.attachShader(program, fragment);
	gl.linkProgram(program);
	if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return none('The WebGL program did not link.');
	const buffer = gl.createBuffer();
	const context = gl;
	let lost = false;
	const onLost = (event: Event) => {
		event.preventDefault();
		lost = true;
	};
	canvas.addEventListener('webglcontextlost', onLost);

	return {
		probe: { path },
		draw(faces, color) {
			if (lost || context.isContextLost()) return false;
			const data: number[] = [];
			for (const face of faces) {
				const [r, g, b] = color(face);
				const [a, bCorner, c, d] = face.points;
				for (const [x, y] of [a, bCorner, c, a, c, d]) data.push(x, -y, r, g, b);
			}
			context.viewport(0, 0, canvas.width, canvas.height);
			context.clearColor(0, 0, 0, 0);
			context.clear(context.COLOR_BUFFER_BIT);
			context.useProgram(program);
			context.bindBuffer(context.ARRAY_BUFFER, buffer);
			context.bufferData(context.ARRAY_BUFFER, new Float32Array(data), context.STATIC_DRAW);
			const position = context.getAttribLocation(program, 'position');
			const tint = context.getAttribLocation(program, 'color');
			context.enableVertexAttribArray(position);
			context.vertexAttribPointer(position, 2, context.FLOAT, false, 20, 0);
			context.enableVertexAttribArray(tint);
			context.vertexAttribPointer(tint, 3, context.FLOAT, false, 20, 8);
			context.drawArrays(context.TRIANGLES, 0, data.length / 5);
			return true;
		},
		dispose() {
			canvas.removeEventListener('webglcontextlost', onLost);
			context.getExtension('WEBGL_lose_context')?.loseContext();
		},
	};
}

/**
 * A CSS colour (`oklch(…)`, `var(--x)` resolved by the caller, any syntax the browser paints) as
 * 0…1 RGB, read back from a 1×1 canvas — the browser converts, so no colour maths is restated.
 */
export function cssColorRgb(cssColor: string): [number, number, number] {
	const canvas = document.createElement('canvas');
	canvas.width = 1;
	canvas.height = 1;
	const context = canvas.getContext('2d', { willReadFrequently: true });
	if (!context) return [0.5, 0.5, 0.5];
	context.fillStyle = cssColor;
	context.fillRect(0, 0, 1, 1);
	const [r, g, b] = context.getImageData(0, 0, 1, 1).data;
	return [r / 255, g / 255, b / 255];
}
