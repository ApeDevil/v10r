/**
 * The moving picture of the landing page's spatial narrative. The build writes one still picture per
 * chapter; this module, loaded only once the narrative comes near the window and never under reduced
 * motion, computes the same model the stills were drawn from (`emergence-narrative.ts`), pins one
 * picture beside the text and draws, for the reader's narrative progress, the frame between the two
 * nearest chapters. Every frame is a pure function of progress and the model, so scrolling back
 * passes through the same frames.
 */
import { chapterAt, moveShare, narrativeProgress } from '#lib/glyphs/glyph-narrative.ts';
import { emergenceModel, emergencePictures } from './emergence-narrative.ts';

const SVG = 'http://www.w3.org/2000/svg';
const NODE = 4;
const EDGE = 3;

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const fixed = (value: number) => String(Math.round(value * 10) / 10);
const shape = (name: string) => document.createElementNS(SVG, name);

export function driveEmergence(root: HTMLElement): () => void {
	const stageBox = root.querySelector<HTMLElement>('[data-emergence-stage]');
	const chapters = [...root.querySelectorAll<HTMLElement>('[data-emergence-chapter]')];
	const stills = chapters.map((chapter) => chapter.querySelector('[data-emergence-picture]'));
	const links = [...root.querySelectorAll<HTMLElement>('[data-emergence-link]')];
	const net = stills[0]?.querySelector('svg')?.cloneNode(false) as SVGSVGElement | undefined;
	if (!stageBox || !net || stills.some((still) => !still)) return () => {};
	const model = emergenceModel(emergencePictures());
	if (model.pictures.length !== chapters.length) return () => {};

	const limit = (stills
		.map((still) => still?.querySelector('.em-limit'))
		.find(Boolean)
		?.cloneNode(false) ?? shape('line')) as SVGLineElement;
	net.append(limit);

	const edgeLooks = model.pictures.map((still) => {
		const looks = new Map<string, number>();
		for (let at = 0; at < still.edges.length; at += EDGE)
			looks.set(`${still.edges[at]} ${still.edges[at + 1]}`, still.edges[at + 2]);
		return looks;
	});
	const edges = [...new Set(edgeLooks.flatMap((looks) => [...looks.keys()]))].map((key) => {
		const [from, to] = key.split(' ').map(Number);
		const element = shape('line');
		net.append(element);
		return { key, from, to, element };
	});
	const nodes = model.ids.map(() => {
		const element = shape('circle');
		element.setAttribute('r', '2.6');
		net.append(element);
		return element;
	});
	const picture = document.createElement('div');
	picture.className = 'em-picture';
	picture.append(net);
	const plates = stills.at(-1)?.querySelector('[data-emergence-plates]')?.cloneNode(true) as HTMLElement | undefined;
	if (plates) picture.append(plates);

	const look = (code: number) =>
		`em-${model.tones[code % model.tones.length]}${code >= model.tones.length ? ' em-dashed' : ''}`;

	stageBox.replaceChildren(picture);
	stageBox.setAttribute('role', 'img');
	stageBox.hidden = false;
	root.classList.add('moving');

	const labels = stills.map((still) => still?.getAttribute('aria-label') ?? '');
	let shownChapter = -1;
	let drawn = Number.NaN;

	const draw = (progress: number) => {
		if (progress === drawn) return;
		drawn = progress;
		const from = Math.min(Math.floor(progress), model.pictures.length - 1);
		const to = Math.min(from + 1, model.pictures.length - 1);
		const share = moveShare(progress);
		const [a, b] = [model.pictures[from], model.pictures[to]];
		const value = (index: number, field: number) =>
			lerp(a.nodes[index * NODE + field], b.nodes[index * NODE + field], share);
		const tones = share < 0.5 ? a.nodes : b.nodes;
		for (const [index, node] of nodes.entries()) {
			node.setAttribute('cx', fixed(value(index, 0)));
			node.setAttribute('cy', fixed(value(index, 1)));
			node.setAttribute('opacity', fixed(value(index, 2)));
			node.setAttribute('class', `em-${model.tones[tones[index * NODE + 3]]}`);
		}
		for (const edge of edges) {
			const [inA, inB] = [edgeLooks[from].get(edge.key), edgeLooks[to].get(edge.key)];
			const opacity = lerp(inA === undefined ? 0 : 1, inB === undefined ? 0 : 1, share);
			edge.element.setAttribute('opacity', fixed(opacity));
			if (opacity === 0) continue;
			edge.element.setAttribute('class', look((share < 0.5 ? (inA ?? inB) : (inB ?? inA)) ?? 0));
			edge.element.setAttribute('x1', fixed(value(edge.from, 0)));
			edge.element.setAttribute('y1', fixed(value(edge.from, 1)));
			edge.element.setAttribute('x2', fixed(value(edge.to, 0)));
			edge.element.setAttribute('y2', fixed(value(edge.to, 1)));
		}
		limit.setAttribute('opacity', fixed(lerp(a.limit, b.limit, share)));
		if (plates) plates.style.opacity = fixed(lerp(a.plates, b.plates, share));

		const chapter = chapterAt(progress, chapters.length);
		if (chapter !== shownChapter) {
			shownChapter = chapter;
			stageBox.setAttribute('aria-label', labels[chapter]);
			for (const [index, item] of chapters.entries()) item.classList.toggle('current', index === chapter);
			for (const [index, link] of links.entries()) {
				if (index === chapter) link.setAttribute('aria-current', 'step');
				else link.removeAttribute('aria-current');
			}
		}
	};

	const beside = window.matchMedia('(min-width: 60rem)');
	let pending = 0;
	const read = () => {
		pending = 0;
		const anchors = chapters.map((chapter) => {
			const box = chapter.getBoundingClientRect();
			return box.top + box.height / 2;
		});
		const top = beside.matches ? 0 : stageBox.getBoundingClientRect().bottom;
		const line = top + (window.innerHeight - top) * (beside.matches ? 0.5 : 0.4);
		draw(Math.round(narrativeProgress(anchors, line) * 1000) / 1000);
	};
	const request = () => {
		if (!pending) pending = requestAnimationFrame(read);
	};

	let listening = false;
	const listen = (on: boolean) => {
		if (on === listening) return;
		listening = on;
		const method = on ? 'addEventListener' : 'removeEventListener';
		window[method]('scroll', request, { passive: true } as AddEventListenerOptions);
		window[method]('resize', request, { passive: true } as AddEventListenerOptions);
		if (on) request();
	};
	const observer = new IntersectionObserver(([entry]) => listen(entry.isIntersecting), { rootMargin: '25% 0px' });
	observer.observe(root);
	read();

	return () => {
		observer.disconnect();
		listen(false);
		if (pending) cancelAnimationFrame(pending);
		root.classList.remove('moving');
		stageBox.hidden = true;
		stageBox.removeAttribute('role');
		stageBox.removeAttribute('aria-label');
		stageBox.replaceChildren();
		for (const chapter of chapters) chapter.classList.remove('current');
		for (const link of links) link.removeAttribute('aria-current');
	};
}
