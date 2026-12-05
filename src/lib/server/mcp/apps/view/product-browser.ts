/**
 * The Product Browser View — the browser program inside the MCP Apps resource
 * `ui://v10r-experiences/product-browser.html`, served by the experiences MCP. Built into one
 * self-contained HTML document by `scripts/mcp/build-app-views.ts`; never imported by the app.
 *
 * It is the website's 3D Product Browser reconstructed from its state, not a picture of it: the
 * View carries the same experience contract, the same stage layout and the same glyph SVG
 * backend, so the classes, the glyphs, detail by size and the unfold/collapse motion are the
 * website's. The host hands it a state (the `open_product_browser` result); from there the
 * person navigates inside the View without a server round trip, and each move is reported to the
 * conversation (`ui/update-model-context`). "Ask about this" sends a chat message
 * (`ui/message`); "Open on v10r.dev" hands the same state back to the website (`ui/open-link`).
 *
 * SVG only: the host's sandbox may refuse WebGL, and the SVG backend is the browser's baseline.
 */
import {
	App,
	applyDocumentTheme,
	applyHostStyleVariables,
	type McpUiHostContext,
	PostMessageTransport,
} from '@modelcontextprotocol/ext-apps';
import { addressOf, SITE_ORIGIN } from '#lib/experiences/experience-address.ts';
import { runExperienceAction } from '#lib/experiences/experience-contract.ts';
import {
	PRODUCT_BROWSER_EXPERIENCE,
	type ProductBrowserSnapshot,
	type ProductBrowserState,
	type ProductClassSummary,
} from '#lib/experiences/product-browser-experience.ts';
import { type DrawnStage, drawStage, stageFrame, stageMarkup } from '#lib/experiences/product-browser-picture.ts';
import { NARROW_FROM, type StageWidth, WIDE_FROM } from '#lib/showcases/3d/product-browser/class-stage.ts';

interface ToolAnswer {
	content?: { type: string; text?: string }[];
	structuredContent?: unknown;
	isError?: boolean;
}

const experience = PRODUCT_BROWSER_EXPERIENCE;
const TRANSITION_MS = 560;

const model: {
	state: ProductBrowserState;
	/** The origin the answering server named: links go back to the deployment that answered. */
	origin: string;
	drawn?: DrawnStage;
	query: string;
	notice: string | null;
	received: boolean;
} = { state: experience.initialState, origin: SITE_ORIGIN, query: '', notice: null, received: false };

const app = new App({ name: 'v10r-product-browser', version: '1.0.0' }, {}, { autoResize: true });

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

// ── The stage ─────────────────────────────────────────────────────────────────────────────────

const stageWidthOf = (pixels: number): StageWidth =>
	pixels >= WIDE_FROM ? 'wide' : pixels < NARROW_FROM ? 'slim' : 'narrow';
const reducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

function stagePixels(): number {
	return document.getElementById('app')?.clientWidth || window.innerWidth || 640;
}

let animation = 0;
/** Move to `state`, animating as the website does, and tell the conversation. */
function go(state: ProductBrowserState, report = true): void {
	const pixels = stagePixels();
	const next = drawStage(state, stageWidthOf(pixels), pixels);
	const from = model.drawn;
	const same = state.classId === model.state.classId;
	model.state = state;
	model.notice = null;
	cancelAnimationFrame(animation);
	if (!from || same || reducedMotion()) {
		model.drawn = next;
		render(next);
	} else {
		const started = performance.now();
		render(stageFrame(from, next, 0));
		const step = (now: number) => {
			const t = Math.min(1, (now - started) / TRANSITION_MS);
			render(stageFrame(from, next, t));
			if (t < 1) animation = requestAnimationFrame(step);
			else model.drawn = next;
		};
		model.drawn = next;
		animation = requestAnimationFrame(step);
	}
	if (report) shareState();
}

function act(name: string, input: Record<string, unknown> = {}): void {
	const outcome = runExperienceAction(experience, model.state, name, input);
	if (!outcome.ok) {
		model.notice = outcome.message;
		render(model.drawn);
		return;
	}
	go(outcome.state);
}

/** Tell the model what the person is looking at now — only where the host offers it. */
function shareState(): void {
	if (!app.getHostCapabilities()?.updateModelContext) return;
	const snapshot = experience.snapshot(model.state);
	void app
		.updateModelContext({
			content: [
				{
					type: 'text',
					text: `The user navigated the 3D Product Browser to: ${addressOf(experience, model.state, model.origin)}\n\n${experience.describe(snapshot)}`,
				},
			],
			structuredContent: { snapshot },
		})
		.catch(() => {});
}

function askAbout(snapshot: ProductBrowserSnapshot): void {
	const subject = snapshot.current
		? `the "${snapshot.current.label}" class (${snapshot.current.id})`
		: 'the heat-pump classes shown';
	void app
		.sendMessage({ role: 'user', content: [{ type: 'text', text: `Explain ${subject} in the 3D Product Browser.` }] })
		.catch(() => {
			model.notice = 'This host does not accept messages from the view.';
			render(model.drawn);
		});
}

function openOnSite(): void {
	const url = addressOf(experience, model.state, model.origin);
	void app.openLink({ url }).catch(() => {
		model.notice = `The host did not open the link. The address is ${url}`;
		render(model.drawn);
	});
}

// ── Render ────────────────────────────────────────────────────────────────────────────────────

const SVG_NS = 'http://www.w3.org/2000/svg';

function overlay(box: { left: number; top: number; width: number; height: number } | undefined): string {
	return box ? `left:${box.left}%;top:${box.top}%;width:${box.width}%;height:${box.height}%` : 'display:none';
}

function depictionBadge(entry: ProductClassSummary): Child {
	return entry.depiction === 'settled'
		? null
		: el('span', { class: 'badge', 'data-depiction': entry.depiction }, entry.depiction);
}

function render(frame: DrawnStage | undefined): void {
	const root = document.getElementById('app');
	if (!root) return;
	const snapshot = experience.snapshot(model.state);
	const atRest = frame === model.drawn;

	const stage = el('div', { class: 'stage', 'data-class': model.state.classId, 'data-moving': String(!atRest) });
	if (frame) {
		stage.style.aspectRatio = String(frame.aspect);
		const svg = document.createElementNS(SVG_NS, 'svg');
		svg.setAttribute('viewBox', frame.viewBox);
		svg.setAttribute('aria-hidden', 'true');
		// Path data and fills are generated here from numbers and token names, never from an answer.
		svg.innerHTML = stageMarkup(frame);
		stage.append(svg);
		if (atRest) {
			const trail = el('ol', { class: 'trail', 'aria-label': 'Where you are' });
			snapshot.trail.forEach((ancestor, index) => {
				const collapses = snapshot.unfolded && index === snapshot.trail.length - 1;
				const target = collapses ? (snapshot.up ?? experience.initialState) : { classId: ancestor.id };
				const item = el('li', { style: overlay(frame.stage.trail.get(ancestor.id)) });
				item.append(
					button(
						ancestor.label,
						{
							class: 'glyph-link',
							...(collapses ? { 'aria-current': 'true', title: `Collapse ${ancestor.label}` } : {}),
						},
						() => go(target),
					),
				);
				trail.append(item);
			});
			const shown = el('ul', { class: 'classes', 'aria-label': 'Product classes' });
			for (const entry of snapshot.shown) {
				const item = el('li', { style: overlay(frame.stage.shown.get(entry.id)) });
				if (snapshot.unfolded || !snapshot.current) {
					item.append(
						button(entry.label, { class: 'glyph-link', 'data-class': entry.id }, () =>
							act('open', { classId: entry.id }),
						),
					);
				} else {
					item.append(el('span', { class: 'glyph-link current', 'aria-current': 'page' }, entry.label));
				}
				shown.append(item);
			}
			stage.append(trail, shown);
		}
	}

	const current = snapshot.current;
	const search = el('input', {
		type: 'search',
		class: 'search',
		placeholder: 'Find a class, e.g. split outdoor',
		'aria-label': 'Find a product class',
	});
	search.value = model.query;
	const matchesList = el('ul', { class: 'matches' });
	const showMatches = () => {
		matchesList.replaceChildren();
		if (model.query.trim() === '') return;
		const outcome = runExperienceAction(experience, model.state, 'find', { query: model.query });
		const matches = (outcome.ok ? (outcome.answer?.matches ?? []) : []) as { id: string; place: string }[];
		if (matches.length === 0) matchesList.append(el('li', { class: 'muted' }, 'No class matches.'));
		for (const match of matches) {
			const item = el('li');
			item.append(
				button(match.place, { class: 'match' }, () => {
					model.query = '';
					act('open', { classId: match.id });
				}),
			);
			matchesList.append(item);
		}
	};
	search.addEventListener('input', () => {
		model.query = search.value;
		showMatches();
	});
	showMatches();

	root.replaceChildren(
		el(
			'div',
			{ class: 'browser' },
			el(
				'header',
				{ class: 'bar' },
				el('h1', {}, current ? current.label : '3D Product Browser'),
				current ? depictionBadge(current) : null,
				el('span', { class: 'spacer' }),
				snapshot.up ? button('Up', { class: 'action' }, () => act('up')) : null,
			),
			stage,
			current?.note ? el('p', { class: 'note' }, current.note) : null,
			model.notice ? el('p', { class: 'notice', role: 'status' }, model.notice) : null,
			search,
			matchesList,
			el(
				'footer',
				{ class: 'actions' },
				button('Ask about this', { class: 'action' }, () => askAbout(snapshot)),
				button('Open on v10r.dev', { class: 'action primary' }, openOnSite),
			),
			el('p', { class: 'caveat' }, snapshot.caveat),
		),
	);
}

// ── Host wiring — handlers before connect, so no one-shot notification is missed ──────────────

function applyContext(context: McpUiHostContext | undefined): void {
	if (!context) return;
	if (context.theme) applyDocumentTheme(context.theme);
	if (context.styles?.variables) applyHostStyleVariables(context.styles.variables);
}

function stateOfInput(args: Record<string, unknown> | undefined): ProductBrowserState | undefined {
	return typeof args?.classId === 'string' ? experience.parseState({ classId: args.classId }) : undefined;
}

app.ontoolinput = (params) => {
	// Draw the requested class at once; the result confirms it (or names a pasted address).
	const state = stateOfInput(params.arguments);
	if (state && !model.received) go(state, false);
};

app.ontoolresult = (result) => {
	const answer = result as ToolAnswer;
	const data = answer.structuredContent as { snapshot?: { state?: unknown }; links?: { address?: string } } | undefined;
	if (answer.isError || !data?.snapshot) {
		model.notice =
			(answer.content ?? [])
				.map((block) => block.text ?? '')
				.join(' ')
				.split('\n')[0] || 'The browser could not open that class.';
		render(model.drawn);
		return;
	}
	if (data.links?.address) {
		try {
			model.origin = new URL(data.links.address).origin;
		} catch {
			// Keep the production origin.
		}
	}
	model.received = true;
	go(experience.parseState(data.snapshot.state) ?? experience.initialState, false);
};

app.onhostcontextchanged = (context) => applyContext(context);
app.onteardown = async () => ({});

let resizeTimer = 0;
window.addEventListener('resize', () => {
	clearTimeout(resizeTimer);
	resizeTimer = window.setTimeout(() => {
		const pixels = stagePixels();
		model.drawn = drawStage(model.state, stageWidthOf(pixels), pixels);
		render(model.drawn);
	}, 120);
});

go(experience.initialState, false);
app
	.connect(new PostMessageTransport(window.parent, window.parent))
	.then(() => applyContext(app.getHostContext()))
	.catch(() => {
		model.notice = 'This view runs inside an MCP Apps host; none answered. Showing the entry.';
		render(model.drawn);
	});
