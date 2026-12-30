import {
	Mesh,
	OrthographicCamera,
	PlaneGeometry,
	Scene,
	ShaderMaterial,
	SRGBColorSpace,
	type Texture,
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

const DEFOCUS = /* glsl */ `
uniform sampler2D picture;
uniform vec2 reach;
varying vec2 vUv;
void main() {
	vec3 sum = vec3(0.0);
	float whole = 0.0;
	for (int i = 0; i < 40; i++) {
		float r = sqrt((float(i) + 0.5) / 40.0);
		float a = float(i) * 2.39996;
		vec3 found = texture2D(picture, vUv + vec2(cos(a), sin(a)) * r * reach).rgb;
		float weight = 0.25 + dot(found, found);
		sum += found * weight;
		whole += weight;
	}
	gl_FragColor = vec4(sum / whole, 1.0);
}
`;

const COPY = 'uniform sampler2D picture; varying vec2 vUv; void main() { gl_FragColor = texture2D(picture, vUv); }';

const FINISH = /* glsl */ `
uniform sampler2D picture;
uniform sampler2D near;
uniform sampler2D far;
varying vec2 vUv;
void main() {
	vec3 color = texture2D(picture, vUv).rgb;
	vec3 glow = texture2D(near, vUv).rgb * 0.34 + texture2D(far, vUv).rgb * 0.5;
	color = 1.0 - (1.0 - color) * (1.0 - min(glow, 0.9));
	vec2 off = (vUv - 0.5) * vec2(1.0, 0.85);
	color *= 1.0 - smoothstep(0.28, 0.85, length(off)) * 0.5;
	gl_FragColor = vec4(color, 1.0);
}
`;

const small = (samples = 0) => new WebGLRenderTarget(1, 1, { samples, depthBuffer: samples > 0 });

/** Finishes a picture like a camera would: light blooms, and what is out of focus is soft. */
export class StageFinish {
	readonly #renderer: WebGLRenderer;
	readonly #picture = small(SAMPLES);
	readonly #soft = [small(), small()] as const;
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
	readonly #defocus = pass(DEFOCUS, { picture: { value: null }, reach: { value: new Vector2() } });
	readonly #copy = pass(COPY, { picture: { value: null } });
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
		this.#quad.frustumCulled = false;
		this.#scene.add(this.#quad);
	}

	get target() {
		return this.#picture;
	}

	resize(width: number, height: number) {
		const [w, h] = [Math.max(1, Math.round(width)), Math.max(1, Math.round(height))];
		this.#picture.setSize(w, h);
		for (const target of this.#soft) target.setSize(w >> 1 || 1, h >> 1 || 1);
		for (const target of this.#near) target.setSize(Math.ceil(w / NEAR_GLOW), Math.ceil(h / NEAR_GLOW));
		for (const target of this.#far) target.setSize(Math.ceil(w / FAR_GLOW), Math.ceil(h / FAR_GLOW));
	}

	#run(material: ShaderMaterial, picture: Texture | null, to: WebGLRenderTarget | null) {
		if (picture) material.uniforms.picture.value = picture;
		this.#quad.material = material;
		this.#renderer.setRenderTarget(to);
		this.#renderer.render(this.#scene, this.#eye);
	}

	/** Softens what has been drawn so far and puts it back, so that sharp things can go on top. */
	defocus(share: number) {
		const { width, height } = this.#picture;
		const reach = height * 0.022 * share;
		const [wide, fine] = this.#soft;
		this.#defocus.uniforms.reach.value.set(reach / width, reach / height);
		this.#run(this.#defocus, this.#picture.texture, wide);
		this.#defocus.uniforms.reach.value.multiplyScalar(0.3);
		this.#run(this.#defocus, wide.texture, fine);
		this.#run(this.#copy, fine.texture, this.#picture);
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
		for (const target of [this.#picture, ...this.#soft, ...this.#near, ...this.#far]) target.dispose();
		for (const material of [this.#bright, this.#spread, this.#defocus, this.#copy, this.#finish]) material.dispose();
		this.#quad.geometry.dispose();
	}
}
