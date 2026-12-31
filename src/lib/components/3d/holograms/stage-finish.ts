import {
	DepthTexture,
	Mesh,
	MultiplyBlending,
	OrthographicCamera,
	type PerspectiveCamera,
	PlaneGeometry,
	Scene,
	ShaderMaterial,
	SRGBColorSpace,
	type Texture,
	UnsignedIntType,
	Vector2,
	type WebGLRenderer,
	WebGLRenderTarget,
} from 'three';

const SAMPLES = 4;
const NEAR_GLOW = 4;
const FAR_GLOW = 16;

const VERTEX = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';

const pass = (fragmentShader: string, uniforms: ShaderMaterial['uniforms']) =>
	new ShaderMaterial({ vertexShader: VERTEX, fragmentShader, uniforms, depthTest: false, depthWrite: false });

const BRIGHT = /* glsl */ `
uniform sampler2D picture;
uniform vec2 texel;
uniform float threshold;
varying vec2 vUv;
void main() {
	vec3 sum = vec3(0.0);
	for (int x = -1; x <= 1; x += 2)
		for (int y = -1; y <= 1; y += 2) sum += texture2D(picture, vUv + vec2(x, y) * texel).rgb;
	sum *= 0.25;
	float cold = max(sum.b, sum.g) - sum.r;
	float top = max(sum.r, max(sum.g, sum.b));
	float kept = smoothstep(threshold, 1.0, top) * (0.35 + 0.65 * smoothstep(0.05, 0.4, cold));
	gl_FragColor = vec4(threshold > 0.0 ? sum * kept : sum, 1.0);
}
`;

const SPREAD = /* glsl */ `
uniform sampler2D picture;
uniform vec2 way;
varying vec2 vUv;
void main() {
	vec3 sum = texture2D(picture, vUv).rgb * 0.227;
	sum += (texture2D(picture, vUv + way * 1.385).rgb + texture2D(picture, vUv - way * 1.385).rgb) * 0.316;
	sum += (texture2D(picture, vUv + way * 3.231).rgb + texture2D(picture, vUv - way * 3.231).rgb) * 0.0703;
	gl_FragColor = vec4(sum, 1.0);
}
`;

const DEPTH = /* glsl */ `
uniform highp sampler2D depth;
uniform vec2 range;
float awayAt(vec2 at) {
	float z = texture2D(depth, at).r * 2.0 - 1.0;
	return 2.0 * range.x * range.y / (range.y + range.x - z * (range.y - range.x));
}
`;

const NOISE = `float noise(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }`;

const CREVICES = /* glsl */ `
${DEPTH}
${NOISE}
uniform vec2 view;
uniform vec2 texel;
varying vec2 vUv;
vec3 placeAt(vec2 at) { return vec3((at * 2.0 - 1.0) * view, -1.0) * awayAt(at); }
void main() {
	vec3 here = placeAt(vUv);
	if (-here.z > range.y * 0.6) { gl_FragColor = vec4(1.0); return; }
	vec3 right = placeAt(vUv + vec2(texel.x, 0.0)) - here;
	vec3 left = here - placeAt(vUv - vec2(texel.x, 0.0));
	vec3 up = placeAt(vUv + vec2(0.0, texel.y)) - here;
	vec3 down = here - placeAt(vUv - vec2(0.0, texel.y));
	vec3 normal = normalize(cross(abs(right.z) < abs(left.z) ? right : left, abs(up.z) < abs(down.z) ? up : down));
	float reach = 0.075;
	vec2 onPicture = reach / (view * -here.z) * 0.5;
	float turn = noise(gl_FragCoord.xy) * 6.2832;
	float closed = 0.0;
	for (int i = 0; i < 14; i++) {
		float r = sqrt((float(i) + 0.5) / 14.0);
		float a = float(i) * 2.39996 + turn;
		vec3 way = placeAt(vUv + vec2(cos(a), sin(a)) * r * onPicture) - here;
		float far = length(way);
		closed += max(dot(way / max(far, 1e-4), normal) - 0.12, 0.0) * smoothstep(reach * 2.2, reach * 0.6, far);
	}
	float open = clamp(1.0 - closed / 14.0 * 2.6, 0.0, 1.0);
	gl_FragColor = vec4(open, awayAt(vUv) / range.y, 0.0, 1.0);
}
`;

const SETTLE_CREVICES = /* glsl */ `
uniform sampler2D picture;
uniform vec2 texel;
varying vec2 vUv;
void main() {
	vec2 here = texture2D(picture, vUv).rg;
	float sum = 0.0;
	float whole = 0.0;
	for (int x = -2; x <= 2; x++)
		for (int y = -2; y <= 2; y++) {
			vec2 found = texture2D(picture, vUv + vec2(x, y) * texel).rg;
			float weight = exp(-abs(found.g - here.g) * 900.0);
			sum += found.r * weight;
			whole += weight;
		}
	float open = sum / whole;
	gl_FragColor = vec4(mix(vec3(0.16, 0.13, 0.17), vec3(1.0), open), 1.0);
}
`;

const BLUR_AT = /* glsl */ `
${DEPTH}
uniform float focus;
uniform float aperture;
float blurAt(vec2 at) { return clamp(abs(1.0 / awayAt(at) - 1.0 / focus) * aperture, 0.0, 1.0); }
`;

const DEFOCUS = /* glsl */ `
${BLUR_AT}
uniform sampler2D picture;
uniform vec2 reach;
varying vec2 vUv;
void main() {
	float here = blurAt(vUv);
	vec3 sum = texture2D(picture, vUv).rgb;
	float whole = 1.0;
	float widest = here;
	vec2 tile = mod(floor(gl_FragCoord.xy), 4.0);
	float turn = (tile.x * 4.0 + mod(tile.x + tile.y, 4.0)) / 16.0 * 6.2832;
	for (int i = 0; i < 44; i++) {
		float r = sqrt((float(i) + 0.5) / 44.0);
		float a = float(i) * 2.39996 + turn;
		vec2 at = vUv + vec2(cos(a), sin(a)) * r * reach;
		float there = blurAt(at);
		float behind = step(awayAt(vUv), awayAt(at));
		float spread = mix(there, min(there, here), behind);
		vec3 found = texture2D(picture, at).rgb;
		float weight = smoothstep(r - 0.12, r + 0.02, spread) * (0.4 + dot(found, found));
		sum += found * weight;
		whole += weight;
		widest = max(widest, there * smoothstep(r - 0.12, r + 0.02, there) * (1.0 - behind));
	}
	gl_FragColor = vec4(sum / whole, smoothstep(0.02, 0.22, widest));
}
`;

const SETTLE_DEFOCUS = /* glsl */ `
uniform sampler2D picture;
uniform vec2 texel;
varying vec2 vUv;
void main() {
	vec4 sum = vec4(0.0);
	for (int x = 0; x < 4; x++)
		for (int y = 0; y < 4; y++) sum += texture2D(picture, vUv + (vec2(x, y) - 1.5) * texel);
	gl_FragColor = sum / 16.0;
}
`;

const FINISH = /* glsl */ `
uniform sampler2D picture;
uniform sampler2D near;
uniform sampler2D far;
varying vec2 vUv;
void main() {
	vec3 color = texture2D(picture, vUv).rgb;
	vec3 glow = texture2D(near, vUv).rgb * 0.26 + texture2D(far, vUv).rgb * 0.42;
	color = 1.0 - (1.0 - color) * (1.0 - min(glow, 0.9));
	vec2 off = (vUv - 0.5) * vec2(1.0, 0.85);
	color *= 1.0 - smoothstep(0.3, 0.9, length(off)) * 0.42;
	gl_FragColor = vec4(color, 1.0);
}
`;

const small = (samples = 0) => new WebGLRenderTarget(1, 1, { samples, depthBuffer: samples > 0 });

/** Finishes a picture like a camera would: light blooms, and what is out of focus is soft. */
export class StageFinish {
	readonly #renderer: WebGLRenderer;
	readonly #picture = small(SAMPLES);
	readonly #soft = small();
	readonly #half = small();
	readonly #near = [small(), small()] as const;
	readonly #far = [small(), small()] as const;
	readonly #scene = new Scene();
	readonly #eye = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
	readonly #quad = new Mesh(new PlaneGeometry(2, 2));
	readonly #bright = pass(BRIGHT, {
		picture: { value: null },
		texel: { value: new Vector2() },
		threshold: { value: 0 },
	});
	readonly #spread = pass(SPREAD, { picture: { value: null }, way: { value: new Vector2() } });
	readonly #seen = { depth: { value: null as Texture | null }, range: { value: new Vector2(0.05, 30) } };
	readonly #findCrevices = pass(CREVICES, {
		...this.#seen,
		view: { value: new Vector2() },
		texel: { value: new Vector2() },
	});
	readonly #shadeCrevices = pass(SETTLE_CREVICES, { picture: { value: null }, texel: { value: new Vector2() } });
	readonly #defocus = pass(DEFOCUS, {
		...this.#seen,
		picture: { value: null },
		reach: { value: new Vector2() },
		focus: { value: 1 },
		aperture: { value: 0 },
	});
	readonly #settleDefocus = pass(SETTLE_DEFOCUS, { picture: { value: null }, texel: { value: new Vector2() } });
	readonly #finish = pass(FINISH, {
		picture: { value: this.#picture.texture },
		near: { value: this.#near[0].texture },
		far: { value: this.#far[0].texture },
	});

	constructor(renderer: WebGLRenderer) {
		this.#renderer = renderer;
		this.#picture.texture.colorSpace = SRGBColorSpace;
		this.#picture.texture.internalFormat = 'RGBA8';
		Object.assign(this.#picture, { isXRRenderTarget: true });
		this.#picture.depthTexture = new DepthTexture(1, 1, UnsignedIntType);
		this.#seen.depth.value = this.#picture.depthTexture;
		this.#shadeCrevices.blending = MultiplyBlending;
		this.#shadeCrevices.premultipliedAlpha = true;
		this.#shadeCrevices.transparent = true;
		this.#settleDefocus.transparent = true;
		this.#quad.frustumCulled = false;
		this.#scene.add(this.#quad);
	}

	get target() {
		return this.#picture;
	}

	resize(width: number, height: number) {
		const [w, h] = [Math.max(1, Math.round(width)), Math.max(1, Math.round(height))];
		this.#picture.setSize(w, h);
		for (const target of [this.#soft, this.#half]) target.setSize(w >> 1 || 1, h >> 1 || 1);
		for (const target of this.#near) target.setSize(Math.ceil(w / NEAR_GLOW), Math.ceil(h / NEAR_GLOW));
		for (const target of this.#far) target.setSize(Math.ceil(w / FAR_GLOW), Math.ceil(h / FAR_GLOW));
	}

	#run(material: ShaderMaterial, picture: Texture | null, to: WebGLRenderTarget | null) {
		if (picture) material.uniforms.picture.value = picture;
		this.#quad.material = material;
		this.#renderer.setRenderTarget(to);
		this.#renderer.render(this.#scene, this.#eye);
	}

	seenBy({ near, far, fov, aspect }: PerspectiveCamera) {
		this.#seen.range.value.set(near, far);
		const half = Math.tan((fov * Math.PI) / 360);
		this.#findCrevices.uniforms.view.value.set(half * aspect, half);
	}

	/** Darkens where surfaces close in on each other: under the jaw, between fingers, in folds. */
	shadeCrevices() {
		const { width, height, texture } = this.#half;
		this.#findCrevices.uniforms.texel.value.set(1 / width, 1 / height);
		this.#shadeCrevices.uniforms.texel.value.set(1 / width, 1 / height);
		this.#run(this.#findCrevices, null, this.#half);
		this.#onto(this.#shadeCrevices, texture);
	}

	/** Softens what stands in front of or behind the distance in focus, by how far away it is. */
	defocus(distance: number, aperture: number) {
		const { width, height } = this.#picture;
		const reach = height * 0.024;
		this.#defocus.uniforms.focus.value = distance;
		this.#defocus.uniforms.aperture.value = aperture;
		this.#defocus.uniforms.reach.value.set(reach / width, reach / height);
		const half = this.#half;
		this.#bright.uniforms.texel.value.set(0.5 / half.width, 0.5 / half.height);
		this.#bright.uniforms.threshold.value = 0;
		this.#run(this.#bright, this.#picture.texture, half);
		this.#run(this.#defocus, half.texture, this.#soft);
		this.#settleDefocus.uniforms.texel.value.set(1 / this.#soft.width, 1 / this.#soft.height);
		this.#onto(this.#settleDefocus, this.#soft.texture);
	}

	#onto(material: ShaderMaterial, picture: Texture) {
		this.#renderer.autoClear = false;
		this.#run(material, picture, this.#picture);
		this.#renderer.autoClear = true;
	}

	#blurred(from: Texture, [a, b]: readonly [WebGLRenderTarget, WebGLRenderTarget], by: number, threshold: number) {
		this.#bright.uniforms.texel.value.set(by / a.width / 4, by / a.height / 4);
		this.#bright.uniforms.threshold.value = threshold;
		this.#run(this.#bright, from, a);
		this.#spread.uniforms.way.value.set(1 / a.width, 0);
		this.#run(this.#spread, a.texture, b);
		this.#spread.uniforms.way.value.set(0, 1 / a.height);
		this.#run(this.#spread, b.texture, a);
	}

	show() {
		this.#blurred(this.#picture.texture, this.#near, 1, 0.45);
		this.#blurred(this.#near[0].texture, this.#far, 1, 0);
		this.#run(this.#finish, null, null);
	}

	dispose() {
		for (const target of [this.#picture, this.#soft, this.#half, ...this.#near, ...this.#far]) target.dispose();
		this.#picture.depthTexture?.dispose();
		for (const material of [
			this.#bright,
			this.#spread,
			this.#findCrevices,
			this.#shadeCrevices,
			this.#defocus,
			this.#settleDefocus,
			this.#finish,
		])
			material.dispose();
		this.#quad.geometry.dispose();
	}
}
