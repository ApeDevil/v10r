const STATE = /* glsl */ `
uniform highp sampler2D states;
uniform float mirror;
uniform float layer;
vec4 statePart(float row, int part) { return texelFetch(states, ivec2(part, int(row + 0.5)), 0); }
vec3 placed(float row, vec3 p) {
	vec4 q = vec4(p, 1.0);
	return vec3(dot(statePart(row, 0), q), dot(statePart(row, 1), q) * mirror, dot(statePart(row, 2), q));
}
bool hidden(float row) {
	vec4 state = statePart(row, 3);
	float sharp = statePart(row, 4).x;
	return state.y < 0.004 || state.x < 0.001 || state.w > 0.999 || (layer > 0.5 && abs(layer - 1.0 - sharp) > 0.5);
}
float grain(vec3 p) {
	p = fract(p * vec3(443.897, 441.423, 437.195));
	p += dot(p, p.yzx + 19.19);
	return fract((p.x + p.y) * p.z);
}
`;

export const LINE_VERTEX = /* glsl */ `
${STATE}
attribute vec3 from;
attribute vec3 to;
attribute vec4 stretch;
attribute vec4 look;
uniform vec2 resolution;
uniform float pixel;
varying vec2 vPoint;
varying vec4 vEnds;
varying vec4 vState;
varying vec4 vStretch;
varying vec4 vLook;
varying float vHalf;

void main() {
	float row = look.w;
	vState = statePart(row, 3);
	vStretch = stretch;
	vLook = look;
	vec4 a = projectionMatrix * viewMatrix * vec4(placed(row, from), 1.0);
	vec4 b = projectionMatrix * viewMatrix * vec4(placed(row, to), 1.0);
	vec2 pa = a.xy / a.w * resolution * 0.5;
	vec2 pb = b.xy / b.w * resolution * 0.5;
	vec2 way = pb - pa;
	float size = length(way);
	way = size > 1e-4 ? way / size : vec2(1.0, 0.0);
	float perUnit = projectionMatrix[1][1] * resolution.y * 0.5 / mix(a.w, b.w, 0.5);
	vHalf = max(look.x * statePart(row, 4).y * perUnit * 0.5, 0.5 * pixel);
	float reach = vHalf + max(vHalf * 7.0, 5.0 * pixel) * (look.y > 1.5 && look.y < 2.5 ? 1.3 : (look.y > 0.5 && look.y < 1.5 ? 0.5 : 1.0));
	vec2 point = mix(pa, pb, position.x) + way * (position.x * 2.0 - 1.0) * reach + vec2(-way.y, way.x) * position.y * reach;
	vPoint = point;
	vEnds = vec4(pa, pb);
	vec4 clip = mix(a, b, position.x);
	gl_Position = vec4(point / (resolution * 0.5) * clip.w, clip.z, clip.w);
	if (hidden(row) || stretch.x > vState.x || a.w < 0.05 || b.w < 0.05) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
}
`;

export const LINE_FRAGMENT = /* glsl */ `
uniform vec3 tones[4];
uniform float pixel;
varying vec2 vPoint;
varying vec4 vEnds;
varying vec4 vState;
varying vec4 vStretch;
varying vec4 vLook;
varying float vHalf;

float wave(float s) { return sin(s * 61.0) * 0.5 + sin(s * 143.0 + 1.3) * 0.3 + sin(s * 317.0) * 0.2; }
float hash(float s) { return fract(sin(s * 127.1) * 43758.5453); }
float share01(float s) { return clamp(s, 0.0, 1.0); }

void main() {
	vec2 way = vEnds.zw - vEnds.xy;
	float share = clamp(dot(vPoint - vEnds.xy, way) / max(dot(way, way), 1e-4), 0.0, 1.0);
	float at = mix(vStretch.x, vStretch.y, share);
	if (at > vState.x) discard;
	float run = mix(vStretch.z, vStretch.w, share);
	float away = length(vPoint - vEnds.xy - way * share);
	float byHand = step(1.5, vLook.y) * step(vLook.y, 2.5);
	float drafted = step(0.5, vLook.y) * step(vLook.y, 1.5);
	float halfWidth = vHalf * (1.0 + byHand * 0.35 * wave(run));
	float core = 1.0 - smoothstep(halfWidth - 0.6 * pixel, halfWidth + 0.7 * pixel, away);
	core *= 1.0 - byHand * 0.25 * hash(floor(run * 900.0) + floor(away / pixel) * 17.0);
	float spread = max(vHalf * 2.4, 1.6 * pixel);
	float halo = exp(-pow(max(away - halfWidth, 0.0) / spread, 1.0)) * mix(0.5, 0.2, drafted);
	halo *= 1.0 - smoothstep(0.75, 1.0, away / (vHalf + max(vHalf * 7.0, 5.0 * pixel) * mix(mix(1.0, 0.5, drafted), 1.3, byHand)));
	float dash = vLook.z > 0.0 ? smoothstep(0.0, 0.12, 0.3 - abs(fract(run / vLook.z) - 0.5)) : 1.0;
	float fresh = vState.x < 0.999 ? exp(-(vState.x - at) * 26.0) : 0.0;
	float level = mix(0.85, 0.85, drafted) + vState.z * 0.55 + fresh * 0.9;
	float left = 1.0;
	if (vState.w > 0.0) {
		float order = hash(floor(run * 140.0) + vLook.w * 31.0);
		left = smoothstep(vState.w * 1.25 - 0.25, vState.w * 1.25, order);
		level += (1.0 - left) * left * 3.0;
	}
	float faint = step(3.5, vLook.y) * step(vLook.y, 4.5);
	float streak = step(4.5, vLook.y);
	level *= (1.0 - 0.5 * faint) * mix(1.0, pow(share01(at), 1.6) * smoothstep(1.0, 0.96, at), streak);
	vec3 tone = tones[int(mix(vLook.y, 0.0, max(faint, streak)) + 0.5)];
	vec3 color = mix(tone, vec3(1.0), core * (0.18 + 0.3 * byHand * 0.5 + fresh * 0.5) * (1.0 - drafted * 0.8));
	gl_FragColor = vec4(color * (core + halo) * level * dash * left * vState.y, 1.0);
}
`;

export const GLASS_VERTEX = /* glsl */ `
${STATE}
attribute vec4 face;
attribute vec3 look;
varying vec4 vState;
varying vec4 vFace;
varying vec3 vNormal;
varying vec3 vWorld;
varying vec3 vLocal;
varying vec3 vLook;

void main() {
	vState = statePart(look.x, 3);
	vFace = face;
	vLook = look;
	vLocal = position;
	vWorld = placed(look.x, position);
	vNormal = placed(look.x, normal) - placed(look.x, vec3(0.0));
	gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0);
	if (hidden(look.x) || vState.x < 0.42) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
}
`;

export const GLASS_FRAGMENT = /* glsl */ `
${STATE}
uniform vec3 glass;
uniform vec3 light;
uniform vec3 warm;
uniform vec3 warmWay;
uniform vec3 keyWay;
uniform float inside;
varying vec4 vState;
varying vec4 vFace;
varying vec3 vNormal;
varying vec3 vWorld;
varying vec3 vLocal;
varying vec3 vLook;

void main() {
	vec3 normal = normalize(vNormal) * (inside > 0.5 ? -1.0 : 1.0);
	vec3 view = normalize(cameraPosition - vWorld);
	float facing = clamp(dot(normal, view), 0.0, 1.0);
	float rim = pow(1.0 - facing, 3.0);
	float bend = vLook.z;
	vec2 inner = vFace.zw - abs(vFace.xy);
	float edge = max(min(inner.x, inner.y), 0.0) / max(min(vFace.z, vFace.w), 1e-3);
	float depthGlow = exp(-edge * 10.0) * 0.2 + exp(-edge * 2.6) * 0.09;
	float height = vFace.y / vFace.w * 0.5 + 0.5;
	float flatness = 1.0 - smoothstep(0.0, 0.5, bend);
	float level = 0.015 + 0.045 * height + depthGlow * flatness + rim * 0.34 + bend * 0.2;
	if (vLook.y > 0.5 && vLook.y < 1.5) {
		vec2 cell = abs(fract(vFace.xy / 0.052) - 0.5);
		vec2 px = fwidth(vFace.xy / 0.052);
		level += 0.035 * flatness * max(smoothstep(0.5 - px.x * 1.2, 0.5, cell.x), smoothstep(0.5 - px.y * 1.2, 0.5, cell.y));
	}
	vec3 bounce = reflect(-view, normal);
	float window = smoothstep(0.55, 0.8, dot(bounce, keyWay)) * (0.14 + 0.5 * bend);
	float ember = pow(max(dot(bounce, warmWay), 0.0), 5.0) * (0.12 + 0.95 * bend + 0.5 * rim);
	float solid = mix(0.42, 0.3, step(0.5, vLook.y)) + 0.16 * rim + 0.16 * vState.z;
	level += vState.z * (0.12 + 0.14 * height + 0.2 * bend);
	if (vLook.y > 1.5) {
		level = 0.62 + 0.2 * height + 0.3 * bend + 0.12 * vState.z;
		solid = 0.95;
	}
	float rising = clamp((vState.x - 0.42) / 0.58, 0.0, 1.0);
	float swept = smoothstep(0.0, 0.18, rising * 1.18 - (1.0 - height));
	level += exp(-abs(rising * 1.18 - (1.0 - height) - 0.05) * 30.0) * step(rising, 0.999) * 0.5;
	float left = 1.0;
	if (vState.w > 0.0) {
		float order = grain(floor(vLocal * 150.0) / 150.0 + 0.37) * 0.75 + (1.0 - height) * 0.25;
		left = smoothstep(vState.w * 1.3 - 0.2, vState.w * 1.3 - 0.05, order);
		level += left * (1.0 - left) * 2.5;
	}
	float far = mix(1.0, 0.45, inside);
	float shown = swept * left * vState.y * far;
	vec3 color = glass * solid * 0.6 + light * level + vec3(1.0) * window * 0.5 + warm * ember;
	gl_FragColor = vec4(color * shown, solid * shown);
}
`;

export const LABEL_VERTEX = /* glsl */ `
${STATE}
attribute vec2 look;
varying vec2 vUv;
varying vec4 vState;
varying vec2 vLook;
varying float vAcross;

void main() {
	vUv = uv;
	vLook = look;
	vState = statePart(look.x, 3);
	vAcross = position.z;
	gl_Position = projectionMatrix * viewMatrix * vec4(placed(look.x, vec3(position.xy, 0.0)), 1.0);
	if (hidden(look.x)) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
}
`;

export const LABEL_FRAGMENT = /* glsl */ `
uniform sampler2D atlas;
uniform vec3 tones[4];
varying vec2 vUv;
varying vec4 vState;
varying vec2 vLook;
varying float vAcross;

void main() {
	vec4 ink = texture2D(atlas, vUv);
	float written = vState.x >= 0.999 ? 1.0 : 1.0 - smoothstep(vState.x * 1.15 - 0.15, vState.x * 1.15, vAcross);
	float left = 1.0 - smoothstep(vAcross * 0.5, vAcross * 0.5 + 0.5, vState.w);
	float shown = written * left * vState.y;
	vec3 tone = tones[int(vLook.y + 0.5)];
	float lit = step(1.5, vLook.y) * step(vLook.y, 2.5);
	float halo = ink.g * (mix(0.12, 0.4, lit) + vState.z * 0.8);
	gl_FragColor = vec4((mix(tone, vec3(1.0), vState.z * 0.35) * ink.r + tone * halo) * shown, ink.r * shown);
}
`;
