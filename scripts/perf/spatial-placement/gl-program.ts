/** The one place that sets up WebGL 2, so that every GL placement shares its context settings and its projection. */
import type { Picture } from '../frame-bottleneck/unfold-pictures.ts';
import { type AnyCanvas, type CanvasScale, fitCanvas } from './picture-size.ts';

/** World to clip space under the kernel's isometric view; a nearer point has the larger x + y + z. */
export const PROJECT = `
uniform vec4 box;
vec4 project(vec3 p) {
	vec2 at = 100.0 * vec2((p.x - p.z) * 0.8660254037844387, (p.x + p.z) * 0.5 - p.y);
	vec2 share = (at - box.xy) / box.zw;
	return vec4(share.x * 2.0 - 1.0, 1.0 - share.y * 2.0, -(p.x + p.y + p.z) / 70.0, 1.0);
}`;

const FRAGMENT = `#version 300 es
precision highp float;
in vec4 color;
out vec4 pixel;
void main() { pixel = vec4(color.rgb * color.a, color.a); }`;

export function glContext(canvas: AnyCanvas): WebGL2RenderingContext {
	const gl = canvas.getContext('webgl2', {
		antialias: true,
		alpha: true,
		powerPreference: 'low-power',
	}) as WebGL2RenderingContext | null;
	if (!gl) throw new Error('no WebGL 2 context');
	return gl;
}

export function glProgram(gl: WebGL2RenderingContext, vertex: string, attributes: readonly string[]): WebGLProgram {
	const program = gl.createProgram();
	for (const [type, source] of [
		[gl.VERTEX_SHADER, vertex],
		[gl.FRAGMENT_SHADER, FRAGMENT],
	] as const) {
		const shader = gl.createShader(type) as WebGLShader;
		gl.shaderSource(shader, source);
		gl.compileShader(shader);
		gl.attachShader(program, shader);
	}
	for (const [index, name] of attributes.entries()) gl.bindAttribLocation(program, index, name);
	gl.linkProgram(program);
	if (!gl.getProgramParameter(program, gl.LINK_STATUS))
		throw new Error(gl.getProgramInfoLog(program) ?? 'the program did not link');
	gl.useProgram(program);
	gl.enable(gl.DEPTH_TEST);
	gl.enable(gl.CULL_FACE);
	gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
	return program;
}

/** Solid triangles write depth; see-through ones follow, back to front, and only test it. */
export function drawTriangles(
	gl: WebGL2RenderingContext,
	box: WebGLUniformLocation | null,
	picture: Picture,
	scale: CanvasScale,
	{ triangles, solidTriangles }: { triangles: number; solidTriangles: number },
): void {
	fitCanvas(gl.canvas, picture, scale);
	gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
	const [x, y, width, height] = picture.viewBox.split(' ').map(Number);
	gl.uniform4f(box, x, y, width, height);
	gl.depthMask(true);
	gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
	gl.disable(gl.BLEND);
	if (solidTriangles > 0) gl.drawArrays(gl.TRIANGLES, 0, solidTriangles * 3);
	if (triangles === solidTriangles) return;
	gl.enable(gl.BLEND);
	gl.depthMask(false);
	gl.drawArrays(gl.TRIANGLES, solidTriangles * 3, (triangles - solidTriangles) * 3);
}
