import { Color, Mesh, PlaneGeometry, ShaderMaterial, type Texture, Vector3, Vector4 } from 'three';
import { HOLOGRAM_STAGE_COLORS, HOLOGRAM_TONES } from './hologram-palette.ts';

const VERTEX = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 1.0, 1.0); }';

const POOLS = 4;

const FRAGMENT = /* glsl */ `
uniform vec3 edge;
uniform vec3 middle;
uniform vec3 horizon;
uniform vec3 warm;
uniform vec3 cool;
uniform vec3 eye;
uniform vec3 ahead;
uniform vec3 across;
uniform vec3 above;
uniform vec3 stood;
uniform vec3 feet[2];
uniform vec4 pools[${POOLS}];
uniform sampler2D reflection;
uniform float reflecting;
varying vec2 vUv;

float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }

vec3 room(vec3 way) {
	vec3 behind = normalize(vec3(stood.x, 1.05, stood.z) - eye);
	float off = length((way - behind) * vec3(1.0, 1.25, 1.0));
	vec3 color = mix(edge, middle, exp(-off * off * 5.5));
	color += horizon * exp(-pow(max(way.y + 0.02, 0.0) * 5.0, 1.2)) * 0.3 * exp(-off * off * 1.8);
	return color;
}

vec3 mirrored(vec2 at, float spread) {
	vec3 sum = vec3(0.0);
	float whole = 0.0;
	float shift = hash(gl_FragCoord.xy) - 0.5;
	for (int i = -8; i <= 8; i++) {
		float step = (float(i) + shift) / 8.0;
		float weight = exp(-step * step * 1.6);
		vec2 spot = at + vec2(step * spread * 0.35 * sin(float(i) * 2.4), step * spread);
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
		float grazing = pow(1.0 - clamp(-way.y, 0.0, 1.0), 4.0);
		vec3 ground = edge * 0.9 + room(vec3(way.x, -way.y, way.z)) * (0.1 + 0.5 * grazing);
		vec2 round = spot.xz - stood.xz;
		ground += middle * exp(-dot(round, round) * 0.55) * 0.3;
		vec2 low = round - vec2(-0.9, -0.75);
		ground += warm * exp(-dot(low * vec2(0.8, 1.7), low * vec2(0.8, 1.7))) * 0.2;
		for (int i = 0; i < ${POOLS}; i++) {
			vec2 off = (spot.xz - pools[i].xy) / max(pools[i].z, 1e-3);
			ground += cool * exp(-dot(off, off)) * pools[i].w;
		}
		for (int i = 0; i < 2; i++) {
			vec2 off = (spot.xz - feet[i].xz) / 0.15;
			ground *= 1.0 - 0.78 * exp(-dot(off, off)) * feet[i].y;
		}
		if (reflecting > 0.5) ground += mirrored(vUv, 0.055) * (0.24 + 0.4 * grazing);
		color = mix(color, ground, smoothstep(0.0, 0.09, -way.y));
	}
	gl_FragColor = vec4(color + (hash(gl_FragCoord.xy) - 0.5) / 120.0, 1.0);
}
`;

export const onScreen = (hex: string) => new Color().setStyle(hex).convertLinearToSRGB();

/** A place on the floor that a hologram above it lights: where, how wide, how strong. */
export interface LightPool {
	x: number;
	z: number;
	radius: number;
	level: number;
}

/** The room around the talk: midnight blue that brightens behind Velo, and a polished floor. */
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
				horizon: { value: onScreen(HOLOGRAM_STAGE_COLORS.horizon) },
				warm: { value: onScreen(HOLOGRAM_STAGE_COLORS.rimLight) },
				cool: { value: onScreen(HOLOGRAM_TONES.cyan) },
				eye: { value: new Vector3() },
				ahead: { value: new Vector3() },
				across: { value: new Vector3() },
				above: { value: new Vector3() },
				stood: { value: new Vector3() },
				feet: { value: [new Vector3(), new Vector3()] },
				pools: { value: Array.from({ length: POOLS }, () => new Vector4(0, 0, 1, 0)) },
				reflection: { value: reflection },
				reflecting: { value: 0 },
			},
		});
		this.object = new Mesh(new PlaneGeometry(2, 2), material);
		this.object.frustumCulled = false;
		this.object.renderOrder = -10;
	}

	/** `aside` is where the middle of the view lies in the picture, from -1 to 1 each way. */
	seenFrom(eye: Vector3, look: Vector3, lens: number, aspect: number, aside: readonly [x: number, y: number]) {
		const { uniforms } = this.object.material;
		const ahead = look.clone().sub(eye).normalize();
		const across = ahead
			.clone()
			.cross(new Vector3(0, 1, 0))
			.normalize();
		const above = across.clone().cross(ahead);
		const half = Math.tan((lens * Math.PI) / 360);
		uniforms.eye.value.copy(eye);
		uniforms.across.value.copy(across.multiplyScalar(half * aspect));
		uniforms.above.value.copy(above.multiplyScalar(half));
		uniforms.ahead.value.copy(ahead).addScaledVector(across, -aside[0]).addScaledVector(above, -aside[1]);
	}

	/** Darkens the ground where feet stand; a lifted foot leaves less. */
	stoodOnBy(feet: readonly Vector3[]) {
		const { feet: prints, stood } = this.object.material.uniforms;
		for (const [i, foot] of feet.entries())
			prints.value[i].set(foot.x, Math.max(0, 1 - Math.max(0, foot.y - 0.04) * 6), foot.z);
		stood.value.copy(feet[0]).add(feet[1]).multiplyScalar(0.5);
	}

	litBy(pools: readonly LightPool[]) {
		const strongest = pools.toSorted((a, b) => b.level - a.level);
		for (const [i, pool] of (this.object.material.uniforms.pools.value as Vector4[]).entries()) {
			const { x, z, radius, level } = strongest[i] ?? { x: 0, z: 0, radius: 1, level: 0 };
			pool.set(x, z, radius, level);
		}
	}

	set reflecting(reflecting: boolean) {
		this.object.material.uniforms.reflecting.value = reflecting ? 1 : 0;
	}

	dispose() {
		this.object.geometry.dispose();
		this.object.material.dispose();
	}
}
