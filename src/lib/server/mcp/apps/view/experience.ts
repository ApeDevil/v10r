/**
 * The experience View — the program inside the MCP Apps resource
 * `ui://v10r-experiences/experience.html`, served by the experiences MCP for `open_experience`.
 * Built into one self-contained HTML document by `scripts/mcp/build-app-views.ts`; never imported
 * by the app.
 *
 * One View for the reference experiences E1–E5: it carries their contracts, so it rebuilds any of
 * them from the state a tool result hands it, and every change a person makes runs the contract's
 * own `set`/`submit`/`reset` here, without a server round trip, and is reported to the
 * conversation (`ui/update-model-context`). "Ask about this" sends a chat message (`ui/message`);
 * "Open on v10r.dev" hands the state back to the website (`ui/open-link`).
 *
 * Rendering is probed, never assumed: the WebGL scene (E5) asks the host's sandbox for a WebGL 2
 * context, then WebGL 1, and draws the same faces as SVG when it gets neither; the path it got and
 * why are shown and reported, which is how the experiment learns what each host allows.
 */
import {
	App,
	applyDocumentTheme,
	applyHostStyleVariables,
	type McpUiHostContext,
	PostMessageTransport,
} from '@modelcontextprotocol/ext-apps';
import { addressOf, SITE_ORIGIN } from '#lib/experiences/experience-address.ts';
import { type ExperienceIssue, runExperienceAction } from '#lib/experiences/experience-contract.ts';
import { cubeTokenFill } from '#lib/experiences/experience-pictures.ts';
import { tokenMarkup } from '#lib/experiences/glyph-picture.ts';
import { drawGlyph } from '#lib/experiences/glyph-turntable-picture.ts';
import { CUBE_VIEW_BOX, cubeFaces, cubeMarkup } from '#lib/experiences/lit-cube-geometry.ts';
import { type CubeRenderer, cssColorRgb, cubeRenderer, type RenderingProbe } from '#lib/experiences/lit-cube-webgl.ts';
import type { ParameterExperience, ParameterSnapshot, ParameterState } from '#lib/experiences/parameter-experience.ts';
import { type ReferenceExperience, referenceExperience } from '#lib/experiences/reference-experiences.ts';
import { STATIC_IMAGE_GLYPH } from '#lib/experiences/static-image-experience.ts';
import { detailAt } from '#lib/glyphs/glyph-detail.ts';

interface ToolAnswer {
	content?: { type: string; text?: string }[];
	structuredContent?: unknown;
	isError?: boolean;
}

interface Model {
	entry?: ReferenceExperience;
	state?: ParameterState;
	origin: string;
	issues: readonly ExperienceIssue[];
	notice: string | null;
	rendering?: RenderingProbe;
}

const model: Model = { origin: SITE_ORIGIN, issues: [], notice: null };
const app = new App({ name: 'v10r-experience', version: '1.0.0' }, {}, { autoResize: true });
const SVG_NS = 'http://www.w3.org/2000/svg';

/** Debug hook for hosts and tests that want to see what rendering path the View got. */
declare global {
	interface Window {
		v10rExperienceView?: { rendering?: RenderingProbe; experience?: string };
	}
}

// ── DOM helpers — text only; nothing from an answer is parsed as HTML ─────────────────────────

type Child = Node | string | null | false | undefined;
function el<K extends keyof HTMLElementTagNameMap>(
	tag: K,
	attrs: Record<string, string> = {},
	...children: Child[]
): HTMLElementTagNameMap[K] {
	const element = document.createElement(tag);
	for (const [key, value] of Object.entries(attrs)) element.setAttribute(key, value);
	for (const child of children) if (child) element.append(child);
	return element;
}
function button(label: string, attrs: Record<string, string>, onClick: () => void): HTMLButtonElement {
	const element = el('button', { type: 'button', ...attrs }, label);
	element.addEventListener('click', onClick);
	return element;
}

const contract = () => model.entry?.contract as ParameterExperience<unknown> | undefined;

// ── Actions ───────────────────────────────────────────────────────────────────────────────────

function act(name: string, input: Record<string, unknown> = {}): void {
	const current = contract();
	if (!current || !model.state) return;
	const outcome = runExperienceAction(current, model.state, name, input);
	if (!outcome.ok) {
		model.issues = outcome.issues ?? [{ field: '', message: outcome.message }];
		render();
		return;
	}
	model.state = outcome.state;
	model.issues = [];
	model.notice = null;
	render();
	shareState();
}

function shareState(): void {
	const current = contract();
	if (!current || !model.state || !app.getHostCapabilities()?.updateModelContext) return;
	const snapshot = current.snapshot(model.state);
	const rendering = model.rendering
		? `\nRendering: ${model.rendering.path}${model.rendering.reason ? ` (${model.rendering.reason})` : ''}`
		: '';
	void app
		.updateModelContext({
			content: [
				{
					type: 'text',
					text: `The user changed "${current.title}" in the view. Now: ${addressOf(current, model.state, model.origin)}\n\n${current.describe(snapshot)}${rendering}`,
				},
			],
			structuredContent: { experience: current.id, state: model.state, snapshot, rendering: model.rendering ?? null },
		})
		.catch(() => {});
}

function askAbout(): void {
	const current = contract();
	if (!current || !model.state) return;
	void app
		.sendMessage({
			role: 'user',
			content: [
				{
					type: 'text',
					text: `Explain what "${current.title}" shows now: ${addressOf(current, model.state, model.origin)}`,
				},
			],
		})
		.catch(() => {
			model.notice = 'This host does not accept messages from the view.';
			render();
		});
}

function openOnSite(): void {
	const current = contract();
	if (!current || !model.state) return;
	const url = addressOf(current, model.state, model.origin);
	void app.openLink({ url }).catch(() => {
		model.notice = `The host did not open the link. The address is ${url}`;
		render();
	});
}

// ── Pictures ──────────────────────────────────────────────────────────────────────────────────

function svgElement(viewBox: string, markup: string, label: string): SVGSVGElement {
	const svg = document.createElementNS(SVG_NS, 'svg');
	svg.setAttribute('viewBox', viewBox);
	svg.setAttribute('role', 'img');
	svg.setAttribute('aria-label', label);
	// Markup is generated here from numbers and token names, never from an answer.
	svg.innerHTML = markup;
	return svg;
}

let renderer: CubeRenderer | undefined;
let canvas: HTMLCanvasElement | undefined;
const forceSvg = new URLSearchParams(location.search).get('rendering') === 'svg';

function cubePicture(state: ParameterState): HTMLElement {
	const faces = cubeFaces(Number(state.yaw), Number(state.pitch), Number(state.light));
	const tone = String(state.tone);
	const frame = el('div', { class: 'picture cube' });
	if (!canvas) {
		canvas = document.createElement('canvas');
		canvas.width = 480;
		canvas.height = 480;
		canvas.setAttribute('aria-hidden', 'true');
		renderer = cubeRenderer(canvas, forceSvg);
		model.rendering = renderer.probe;
		window.v10rExperienceView = { ...window.v10rExperienceView, rendering: renderer.probe };
	}
	const drawn =
		renderer?.probe.path !== 'svg' &&
		renderer?.draw(faces, (face) => {
			const probe = document.createElement('span');
			probe.style.color = cubeTokenFill(tone)(face);
			document.body.append(probe);
			const rgb = cssColorRgb(getComputedStyle(probe).color);
			probe.remove();
			return rgb;
		});
	if (drawn) frame.append(canvas);
	else {
		if (renderer && renderer.probe.path !== 'svg')
			model.rendering = { path: 'svg', reason: 'The WebGL context was lost.' };
		frame.append(svgElement(CUBE_VIEW_BOX, cubeMarkup(faces, cubeTokenFill(tone)), 'Lit cube'));
	}
	frame.dataset.rendering = model.rendering?.path ?? 'svg';
	return frame;
}

function picture(entry: ReferenceExperience, state: ParameterState): HTMLElement | null {
	switch (entry.rendering) {
		case 'image': {
			const drawing = drawGlyph(STATIC_IMAGE_GLYPH, 'full', 0);
			return el(
				'div',
				{ class: 'picture' },
				svgElement(drawing.viewBox, tokenMarkup(drawing.paths), 'Heat pump glyph'),
			);
		}
		case 'svg': {
			const size = Number(state.size);
			const drawing = drawGlyph(String(state.glyph), detailAt(size), Number(state.yaw));
			const frame = el(
				'div',
				{ class: 'picture glyph' },
				svgElement(drawing.viewBox, tokenMarkup(drawing.paths), String(state.glyph)),
			);
			frame.style.setProperty('--glyph-size', `${size}px`);
			return frame;
		}
		case 'webgl':
			return cubePicture(state);
		default:
			return null;
	}
}

// ── Fields ────────────────────────────────────────────────────────────────────────────────────

function fieldControl(current: ParameterExperience<unknown>, name: string): HTMLElement {
	const field = current.fields.find((candidate) => candidate.name === name);
	const state = model.state as ParameterState;
	if (!field) return el('span');
	const id = `field-${field.name}`;
	const issue = model.issues.find((candidate) => candidate.field === field.name);
	let control: HTMLElement;
	if (field.kind === 'choice') {
		const select = el('select', { id, name: field.name });
		for (const option of field.options) {
			const node = el('option', { value: option.value }, option.label);
			if (option.value === state[field.name]) node.selected = true;
			select.append(node);
		}
		select.addEventListener('change', () => act('set', { [field.name]: select.value }));
		control = select;
	} else if (field.kind === 'switch') {
		const box = el('input', { id, name: field.name, type: 'checkbox' });
		box.checked = state[field.name] === true;
		box.addEventListener('change', () => act('set', { [field.name]: box.checked }));
		control = box;
	} else if (field.kind === 'number') {
		const input = el('input', {
			id,
			name: field.name,
			type: 'number',
			min: String(field.min),
			max: String(field.max),
			step: String(field.step),
			inputmode: 'decimal',
		});
		input.value = String(state[field.name]);
		input.addEventListener('change', () => act('set', { [field.name]: input.value }));
		control = input;
	} else {
		const input = el('input', {
			id,
			name: field.name,
			type: 'text',
			maxlength: String(field.maxLength),
			autocomplete: 'off',
		});
		input.value = String(state[field.name]);
		input.addEventListener('change', () => act('set', { [field.name]: input.value }));
		control = input;
	}
	if (issue) {
		control.setAttribute('aria-invalid', 'true');
		control.setAttribute('aria-describedby', `${id}-issue`);
	}
	return el(
		'div',
		{ class: 'field' },
		el('label', { for: id }, field.kind === 'number' && field.unit ? `${field.label} (${field.unit})` : field.label),
		control,
		issue ? el('p', { class: 'issue', id: `${id}-issue` }, issue.message) : null,
	);
}

/** The contract's description, shown as text: `**x**` and `_x_` markers dropped, never parsed as HTML. */
function describeAsText(markdown: string): HTMLElement {
	const box = el('div', { class: 'result', role: 'status' });
	for (const line of markdown.split('\n')) {
		if (line.trim() === '') continue;
		box.append(el('p', {}, line.replace(/\*\*/g, '').replace(/^_|_$/g, '').replace(/^- /, '• ')));
	}
	return box;
}

// ── Render ────────────────────────────────────────────────────────────────────────────────────

function render(): void {
	const root = document.getElementById('app');
	if (!root) return;
	const current = contract();
	const entry = model.entry;
	if (!current || !entry || !model.state) {
		root.replaceChildren(
			el('p', { class: 'notice', role: 'status' }, model.notice ?? 'Waiting for the host to hand over a state…'),
		);
		return;
	}
	const snapshot = current.snapshot(model.state) as ParameterSnapshot<unknown>;
	// A form element only groups the fields: hosts sandbox the View without `allow-forms`, where a
	// submit event never fires, so submitting is a plain button.
	const form = el('form', { class: 'fields', novalidate: '' });
	form.addEventListener('submit', (event) => event.preventDefault());
	for (const field of current.fields) form.append(fieldControl(current, field.name));
	if (current.submittable) {
		form.append(
			el(
				'div',
				{ class: 'submit-row' },
				button(snapshot.submitted ? 'Submitted' : 'Submit', { class: 'action primary' }, () => act('submit')),
			),
		);
	}
	const general = model.issues.filter((issue) => !current.fields.some((field) => field.name === issue.field));
	root.replaceChildren(
		el(
			'div',
			{ class: 'experience', 'data-experience': current.id },
			el('header', { class: 'bar' }, el('span', { class: 'code' }, entry.code), el('h1', {}, current.title)),
			picture(entry, model.state),
			model.rendering && entry.rendering === 'webgl'
				? el(
						'p',
						{ class: 'rendering', 'data-path': model.rendering.path },
						`Rendering: ${model.rendering.path === 'svg' ? 'SVG fallback' : model.rendering.path.toUpperCase()}${model.rendering.reason ? ` — ${model.rendering.reason}` : ''}`,
					)
				: null,
			current.fields.length > 0 ? form : null,
			general.length > 0
				? el('p', { class: 'issue', role: 'alert' }, general.map((issue) => issue.message).join(' '))
				: null,
			describeAsText(current.describe(snapshot)),
			model.notice ? el('p', { class: 'notice', role: 'status' }, model.notice) : null,
			el(
				'footer',
				{ class: 'actions' },
				current.fields.length > 0 ? button('Reset', { class: 'action' }, () => act('reset')) : null,
				button('Ask about this', { class: 'action' }, askAbout),
				button('Open on v10r.dev', { class: 'action primary' }, openOnSite),
			),
		),
	);
}

// ── Host wiring — handlers before connect, so no one-shot notification is missed ──────────────

function applyContext(context: McpUiHostContext | undefined): void {
	if (!context) return;
	if (context.theme) applyDocumentTheme(context.theme);
	if (context.styles?.variables) applyHostStyleVariables(context.styles.variables);
	if (model.entry) render();
}

app.ontoolresult = (result) => {
	const answer = result as ToolAnswer;
	const data = answer.structuredContent as
		| { experience?: { id?: string }; state?: unknown; links?: { address?: string } }
		| undefined;
	const entry = typeof data?.experience?.id === 'string' ? referenceExperience(data.experience.id) : undefined;
	const state = entry?.contract.parseState(data?.state) as ParameterState | undefined;
	if (answer.isError || !entry || entry.view !== 'experience' || !state) {
		model.notice =
			(answer.content ?? [])
				.map((block) => block.text ?? '')
				.join(' ')
				.split('\n')[0] || 'The host handed over no state this view can show.';
		render();
		return;
	}
	if (data?.links?.address) {
		try {
			model.origin = new URL(data.links.address).origin;
		} catch {
			// Keep the production origin.
		}
	}
	model.entry = entry;
	model.state = state;
	model.issues = [];
	window.v10rExperienceView = { ...window.v10rExperienceView, experience: entry.contract.id };
	render();
	if (entry.rendering === 'webgl') shareState();
};

app.onhostcontextchanged = (context) => applyContext(context);
app.onteardown = async () => {
	renderer?.dispose();
	return {};
};

render();
app
	.connect(new PostMessageTransport(window.parent, window.parent))
	.then(() => applyContext(app.getHostContext()))
	.catch(() => {
		model.notice = 'This view runs inside an MCP Apps host; none answered.';
		render();
	});
