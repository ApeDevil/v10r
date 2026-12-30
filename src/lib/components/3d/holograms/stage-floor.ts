import { Color, Mesh, PlaneGeometry, ShaderMaterial, type Texture, Vector3, Vector4 } from 'three';
import { HOLOGRAM_STAGE_COLORS, HOLOGRAM_TONES } from './hologram-palette.ts';

const VERTEX = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 1.0, 1.0); }';

const FRAGMENT = /* glsl */ `
uniform vec3 edge;
uniform vec3 middle;
uniform vec3 warm;
uniform vec3 cool;
uniform vec3 eye;
uniform vec3 ahead;
uniform vec3 across;
uniform vec3 above;
uniform vec3 feet[2];
uniform vec4 lights[8];
uniform sampler2D reflection;
uniform float reflecting;
uniform float glowing;
uniform float bokeh;
varying vec2 vUv;

float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }

vec3 room(vec3 way) {
	float away = length((vUv - vec2(0.54, 0.56)) * vec2(1.0, 0.8));
	vec3 color = mix(middle, edge, smoothstep(0.05, 0.8, away));
	for (int i = 0; i < 8; i++) {
		float reach = 1.0 - dot(way, normalize(lights[i].xyz));
		float size = lights[i].w * lights[i].w * 0.5;
		float disc = exp(-reach / size) * 0.55 + (1.0 - smoothstep(size * 0.7, size * 1.1, reach)) * 0.2;
		color += warm * disc * bokeh * (0.6 + 0.4 * hash(vec2(float(i), 3.0)));
	}
	return color;
}

vec3 mirrored(vec2 at, float spread) {
	vec3 sum = vec3(0.0);
	float whole = 0.0;
	float shift = hash(gl_FragCoord.xy) - 0.5;
	for (int i = -8; i <= 8; i++) {
		float step = (float(i) + shift) / 8.0;
		float weight = exp(-step * step * 1.6);
		vec2 spot = at + vec2(0.0, step * spread);
		sum += texture2D(reflection, spot).rgb * weight;
		whole += weight;
	}
	return sum / whole;
}

void main() {
	vec2 at = vUv * 2.0 - 1.0;
	vec3 way = normalize(ahead + across * at.x + above * at.y);
	vec3 color = room(way);
	if (way.y < -0.0005) {
		float far = -eye.y / way.y;
		vec3 spot = eye + way * far;
		float near = exp(-far * 0.16);
		vec3 bounced = room(vec3(way.x, -way.y, way.z));
		vec3 ground = edge * 0.75 + bounced * 0.16;
		float pool = exp(-dot(spot.xz, spot.xz) * 0.35);
		ground += middle * pool * 0.42 + warm * exp(-dot(spot.xz + vec2(1.2, 0.5), spot.xz + vec2(1.2, 0.5)) * 0.9) * 0.05;
		vec2 cell = abs(fract(spot.xz / 0.32) - 0.5);
		vec2 px = fwidth(spot.xz / 0.32);
		float line = max(smoothstep(0.5 - px.x * 1.3, 0.5, cell.x), smoothstep(0.5 - px.y * 1.3, 0.5, cell.y));
		ground += cool * line * 0.05 * near * (0.3 + glowing) * smoothstep(0.4, 0.05, max(px.x, px.y));
		for (int i = 0; i < 2; i++) {
			vec2 off = (spot.xz - feet[i].xz) / 0.17;
			ground *= 1.0 - 0.72 * exp(-dot(off, off)) * feet[i].y;
		}
		vec3 seen = reflecting > 0.5 ? mirrored(vUv, 0.07) : vec3(0.0);
		ground += seen * 0.5;
		color = mix(color, ground, smoothstep(0.0, 0.05, -way.y));
	}
	gl_FragColor = vec4(color + (hash(gl_FragCoord.xy) - 0.5) / 140.0, 1.0);
}
`;

/** Warm lights far behind the stage, out of focus: a direction and a size in radians. */
const FAR_LIGHTS: readonly (readonly [number, number, number, number])[] = [
	[-0.85, 0.16, -1, 0.15],
	[-0.6, 0.42, -1, 0.09],
	[-1.25, 0.02, -0.8, 0.2],
	[0.98, 0.3, -0.9, 0.12],
	[1.25, 0.05, -0.75, 0.18],
	[0.3, 0.55, -1, 0.08],
	[-0.12, 0.05, -1, 0.1],
	[0.55, 0.02, -1, 0.11],
];

export const onScreen = (hex: string) => new Color().setStyle(hex).convertLinearToSRGB();

/** The room around the talk: a dark backdrop with far warm lights, and a floor that reflects holograms. */
export class StageFloor {
	readonly object: Mesh<PlaneGeometry, ShaderMaterial>;

	constructor(reflection: Texture) {
		const material = new ShaderMaterial({
			vertexShader: VERTEX,
			fragmentShader: FRAGMENT,
			depthTest: false,
			depthWrite: false,
			uniforms: {
				edge: { value: onScreen(HOLOGRAM_STAGE_COLORS.backdropEdge) },
				middle: { value: onScreen(HOLOGRAM_STAGE_COLORS.backdropMiddle) },
				warm: { value: onScreen(HOLOGRAM_STAGE_COLORS.rimLight) },
				cool: { value: onScreen(HOLOGRAM_TONES.cyan) },
				eye: { value: new Vector3() },
				ahead: { value: new Vector3() },
				across: { value: new Vector3() },
				above: { value: new Vector3() },
				feet: { value: [new Vector3(), new Vector3()] },
				lights: { value: FAR_LIGHTS.map((light) => new Vector4(...light)) },
				reflection: { value: reflection },
				reflecting: { value: 0 },
				glowing: { value: 0 },
				bokeh: { value: 0.34 },
			},
		});
		this.object = new Mesh(new PlaneGeometry(2, 2), material);
		this.object.frustumCulled = false;
		this.object.renderOrder = -10;
	}

	seenFrom(eye: Vector3, look: Vector3, lens: number, aspect: number) {
		const { uniforms } = this.object.material;
		const ahead = look.clone().sub(eye).normalize();
		const across = ahead
			.clone()
			.cross(new Vector3(0, 1, 0))
			.normalize();
		const above = across.clone().cross(ahead);
		const half = Math.tan((lens * Math.PI) / 360);
		uniforms.eye.value.copy(eye);
		uniforms.ahead.value.copy(ahead);
		uniforms.across.value.copy(across.multiplyScalar(half * aspect));
		uniforms.above.value.copy(above.multiplyScalar(half));
	}

	/** Darkens the ground where feet stand; a lifted foot leaves less. */
	stoodOnBy(feet: readonly Vector3[]) {
		for (const [i, foot] of feet.entries())
			this.object.material.uniforms.feet.value[i].set(foot.x, Math.max(0, 1 - Math.max(0, foot.y - 0.04) * 6), foot.z);
	}

	shine(holograms: number, reflecting: boolean) {
		this.object.material.uniforms.glowing.value = holograms;
		this.object.material.uniforms.reflecting.value = reflecting ? 1 : 0;
	}

	dispose() {
		this.object.geometry.dispose();
		this.object.material.dispose();
	}
}
