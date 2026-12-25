/** Draws finished vertices, whoever computed them: the same commands on the page and in a worker. */
import type { GlyphVertices } from '#lib/glyphs/glyph-vertices.ts';
import { nextTask } from '../compute-location/next-task.ts';
import type { Picture } from '../frame-bottleneck/unfold-pictures.ts';
import { drawTriangles, glContext, glProgram, PROJECT } from './gl-program.ts';
import type { AnyCanvas, CanvasScale } from './picture-size.ts';

const VERTEX = `#version 300 es
in vec3 position;
in vec4 tint;
out vec4 color;
${PROJECT}
void main() { gl_Position = project(position); color = tint; }`;

export class VertexDrawing {
	#gl: WebGL2RenderingContext;
	#scale: CanvasScale;
	#box: WebGLUniformLocation | null;
	#buffers: { buffer: WebGLBuffer; size: number; bytes: number }[];

	constructor(canvas: AnyCanvas, scale: CanvasScale) {
		const gl = glContext(canvas);
		this.#gl = gl;
		this.#scale = scale;
		this.#box = gl.getUniformLocation(glProgram(gl, VERTEX, ['position', 'tint']), 'box');
		this.#buffers = [3, 4].map((size, index) => {
			const buffer = gl.createBuffer();
			gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
			gl.enableVertexAttribArray(index);
			gl.vertexAttribPointer(index, size, gl.FLOAT, false, 0, 0);
			return { buffer, size, bytes: 0 };
		});
	}

	draw(picture: Picture, vertices: GlyphVertices): void {
		const gl = this.#gl;
		for (const [index, held] of this.#buffers.entries()) {
			const array = index === 0 ? vertices.positions : vertices.colors;
			const used = vertices.triangles * 3 * held.size;
			gl.bindBuffer(gl.ARRAY_BUFFER, held.buffer);
			if (used * 4 > held.bytes) {
				held.bytes = array.byteLength;
				gl.bufferData(gl.ARRAY_BUFFER, held.bytes, gl.DYNAMIC_DRAW);
			}
			gl.bufferSubData(gl.ARRAY_BUFFER, 0, array, 0, used);
		}
		drawTriangles(gl, this.#box, picture, this.#scale, vertices);
	}

	/** Resolves when the pixels are filled. Asks again task after task, which a worker can afford and a page cannot. */
	async pixelsFilled(): Promise<void> {
		const gl = this.#gl;
		const fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0) as WebGLSync;
		gl.flush();
		while (gl.getSyncParameter(fence, gl.SYNC_STATUS) !== gl.SIGNALED) await nextTask();
		gl.deleteSync(fence);
	}

	get graphicsBytes(): number {
		return this.#buffers.reduce((sum, { bytes }) => sum + bytes, 0);
	}

	dispose(): void {
		this.#gl.getExtension('WEBGL_lose_context')?.loseContext();
	}
}
