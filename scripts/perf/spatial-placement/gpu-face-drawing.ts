/** The page states where each solid stands; the vertex shader works out its faces, light and colour. */
import { GLYPH_LIGHT } from '#lib/glyphs/glyph-shading.ts';
import type { GlyphPalette } from '#lib/glyphs/glyph-vertices.ts';
import type { Picture } from '../frame-bottleneck/unfold-pictures.ts';
import { SolidTables, TEXELS_PER_CORNER, TEXELS_PER_SOLID, TEXTURE_WIDTH } from './face-texture.ts';
import { drawTriangles, glContext, glProgram, PROJECT } from './gl-program.ts';
import type { AnyCanvas, CanvasScale } from './picture-size.ts';

const vec3 = (values: readonly number[]) => `vec3(${values.map((value) => value.toFixed(6)).join(', ')})`;

/** `faceLight`, `faceAppearance` and `faceColor` of the kernel, with the same rounding to whole percents. */
const VERTEX = `#version 300 es
precision highp float;
in uint which;
uniform highp sampler2D solids;
uniform highp sampler2D corners;
uniform vec3 shade;
uniform vec3 wash;
out vec4 color;
${PROJECT}
vec4 at(sampler2D table, int texel) { return texelFetch(table, ivec2(texel % ${TEXTURE_WIDTH}, texel / ${TEXTURE_WIDTH}), 0); }
float whole(float value) { return floor(value + 0.5); }
void main() {
	int solid = int(which >> 16) * ${TEXELS_PER_SOLID};
	int corner = int(which & 65535u) * ${TEXELS_PER_CORNER};
	vec4 place = at(solids, solid);
	vec4 half_ = at(solids, solid + 1);
	vec3 tone = at(solids, solid + 2).rgb;
	vec2 looks = at(solids, solid + 3).xy;
	vec4 local = at(corners, corner);
	vec4 edge = at(corners, corner + 1);
	float light = local.w;
	if (edge.w > 0.5) {
		vec2 across = edge.z < 0.5 ? half_.yz : edge.z < 1.5 ? half_.zx : half_.xy;
		vec2 n = normalize(vec2(edge.y * across.y, -edge.x * across.x));
		vec3 normal = edge.z < 0.5 ? vec3(0.0, n) : edge.z < 1.5 ? vec3(n.y, 0.0, n.x) : vec3(n, 0.0);
		light = min(100.0, whole(100.0 * (0.62 + 0.38 * max(0.0, dot(normal, ${vec3(GLYPH_LIGHT)})) / ${GLYPH_LIGHT[1]})));
	}
	light = place.w > 0.5 ? 100.0 : whole(max(0.0, 100.0 - (100.0 - light) * half_.w));
	color = vec4(mix(mix(shade, tone, light / 100.0), wash, looks.x), looks.y);
	gl_Position = project(local.xyz * half_.xyz + place.xyz);
}`;

export class GpuFaceDrawing {
	#gl: WebGL2RenderingContext;
	#scale: CanvasScale;
	#tables: SolidTables;
	#box: WebGLUniformLocation | null;
	#textures: { texture: WebGLTexture; rows: number }[];
	#streamBytes = 0;
	/** Bytes handed to the graphics path for the last picture. */
	uploaded = 0;

	constructor(canvas: AnyCanvas, scale: CanvasScale, palette: GlyphPalette) {
		const gl = glContext(canvas);
		this.#gl = gl;
		this.#scale = scale;
		this.#tables = new SolidTables(palette);
		const program = glProgram(gl, VERTEX, ['which']);
		this.#box = gl.getUniformLocation(program, 'box');
		gl.uniform3fv(gl.getUniformLocation(program, 'shade'), palette.shade);
		gl.uniform3fv(gl.getUniformLocation(program, 'wash'), palette.wash);
		this.#textures = ['solids', 'corners'].map((name, unit) => {
			gl.uniform1i(gl.getUniformLocation(program, name), unit);
			const texture = gl.createTexture();
			gl.activeTexture(gl.TEXTURE0 + unit);
			gl.bindTexture(gl.TEXTURE_2D, texture);
			for (const side of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER])
				gl.texParameteri(gl.TEXTURE_2D, side, gl.NEAREST);
			return { texture, rows: 0 };
		});
		gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
		gl.enableVertexAttribArray(0);
		gl.vertexAttribIPointer(0, 1, gl.UNSIGNED_INT, 0, 0);
	}

	draw(picture: Picture): void {
		const gl = this.#gl;
		this.uploaded = 0;
		const table = this.#tables.of(picture.pose);
		const texels = picture.pose.solids.length * TEXELS_PER_SOLID;
		this.#upload(0, table.solids, [0, Math.ceil(texels / TEXTURE_WIDTH)]);
		const { corners } = this.#tables;
		if (corners.dirty) this.#upload(1, corners.data, corners.dirty);
		corners.dirty = undefined;
		if (table.streamChanged) {
			const used = table.triangles * 3;
			if (used * 4 > this.#streamBytes) {
				this.#streamBytes = table.stream.byteLength;
				gl.bufferData(gl.ARRAY_BUFFER, this.#streamBytes, gl.DYNAMIC_DRAW);
			}
			gl.bufferSubData(gl.ARRAY_BUFFER, 0, table.stream, 0, used);
			this.uploaded += used * 4;
		}
		drawTriangles(gl, this.#box, picture, this.#scale, table);
	}

	get graphicsBytes(): number {
		return this.#textures.reduce((sum, { rows }) => sum + rows * TEXTURE_WIDTH * 16, this.#streamBytes);
	}

	dispose(): void {
		this.#gl.getExtension('WEBGL_lose_context')?.loseContext();
	}

	#upload(unit: number, data: Float32Array, [from, to]: readonly [number, number]): void {
		const gl = this.#gl;
		const held = this.#textures[unit];
		const rows = data.length / (TEXTURE_WIDTH * 4);
		gl.activeTexture(gl.TEXTURE0 + unit);
		if (held.rows !== rows) {
			held.rows = rows;
			gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, TEXTURE_WIDTH, rows, 0, gl.RGBA, gl.FLOAT, data);
			this.uploaded += data.byteLength;
			return;
		}
		const [first, count] = [from * TEXTURE_WIDTH * 4, (to - from) * TEXTURE_WIDTH * 4];
		gl.texSubImage2D(
			gl.TEXTURE_2D,
			0,
			0,
			from,
			TEXTURE_WIDTH,
			to - from,
			gl.RGBA,
			gl.FLOAT,
			data.subarray(first, first + count),
		);
		this.uploaded += count * 4;
	}
}
