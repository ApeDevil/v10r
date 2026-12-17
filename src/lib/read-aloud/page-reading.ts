/**
 * Reading the page itself: the bar a reader opens from the shell's Read aloud entry, on any page.
 * It reads the page's main region (`PAGE_READING_ROOT`) with the page's one narration, from the
 * beginning, from a section, from a paragraph the reader picks, or from the text they selected.
 * Picking is a mode the reader turns on: until then clicks, links, selection and forms behave as
 * always, and a pick, or Escape, ends it. Its markup and words arrive with Voice Assistance's
 * (`assistanceMarkup`), from the same origin, on the first opening; nothing runs before.
 */
import { loadNarration, stopReadAloud } from './attach.ts';
import { showReadAloudState } from './control-state.ts';
import { HEADING_TAG, PAGE_READING_ROOT } from './prose.ts';
import { readableSegments } from './readable-text.ts';
import { assistanceMarkup, showVoiceAssistance, type VoiceView } from './voice-assistance.ts';

let bar: HTMLElement | null = null;
let start: HTMLElement;
let opener: HTMLElement | null = null;
let sections: Element[] = [];

const supported = () => 'speechSynthesis' in window && 'SpeechSynthesisUtterance' in window;
const root = () => document.getElementById(PAGE_READING_ROOT);
const part = (name: string) => bar?.querySelector<HTMLElement>(`[data-page-reading="${name}"]`) ?? null;

export async function openPageReading(from: HTMLElement): Promise<void> {
	bar ??= await place();
	if (!bar) return;
	opener = from;
	bar.hidden = false;
	refresh();
	start.focus();
}

export function pageNavigated(): void {
	if (!bar || bar.hidden) return;
	stopPicking();
	stopReadAloud();
	refresh();
}

async function place(): Promise<HTMLElement | null> {
	const placed = (await assistanceMarkup())?.reading;
	if (!placed) return null;
	start = placed.querySelector<HTMLElement>('[data-read-aloud]') as HTMLElement;
	start.hidden = false;
	placed.addEventListener('click', (event) => {
		const button = (event.target as Element).closest<HTMLElement>('button');
		if (button) void act(button);
	});
	placed.addEventListener('pointerdown', (event) => {
		if ((event.target as Element).closest('[data-page-reading="selection"]')) event.preventDefault();
	});
	document.addEventListener('selectionchange', () => {
		const selection = part('selection');
		if (selection) selection.hidden = !selectedBlock();
	});
	return placed;
}

async function act(button: HTMLElement): Promise<void> {
	const action = button.dataset.pageReading;
	if (button === start) return read();
	if (action === 'close') return close();
	if (action === 'pick') return part('pick')?.ariaPressed === 'true' ? stopPicking() : startPicking();
	if (action === 'selection') return read(selectedBlock() ?? undefined);
	if (action === 'section') {
		(button.closest('details') as HTMLDetailsElement).open = false;
		return read(sections[Number(button.dataset.pageReadingTarget)]);
	}
	if (action === 'voices' || action === 'trouble') return assist(action);
}

async function read(from?: Element): Promise<void> {
	stopPicking();
	if (!supported()) return showVoiceAssistance(start);
	const narration = await loadNarration();
	if (from && start.dataset.readAloudState === 'reading') narration.stop();
	await narration.activate(start, from);
}

async function assist(view: VoiceView): Promise<void> {
	if (!supported()) return showVoiceAssistance(start, undefined, view === 'trouble' ? 'trouble' : 'setup');
	(await loadNarration()).assist(start, view);
}

function close(): void {
	stopPicking();
	stopReadAloud();
	if (bar) bar.hidden = true;
	opener?.focus();
}

function refresh(): void {
	if (!bar) return;
	const region = root();
	const lang = document.documentElement.lang || 'en';
	const segments = region ? readableSegments([region], lang) : [];
	bar.dataset.pageReadingState = segments.length > 0 ? 'ready' : 'empty';
	if (start.dataset.readAloudState !== 'reading') showReadAloudState(start, supported() ? 'idle' : 'unavailable');
	const model = bar.querySelector<HTMLTemplateElement>('template[data-page-reading-section]')?.content
		.firstElementChild;
	const headings = segments.filter((segment) => HEADING_TAG.test(segment.block.localName));
	sections = headings.map((segment) => segment.block);
	bar.querySelector('[data-page-reading-sections]')?.replaceChildren(
		...headings.map((segment, index) => {
			const button = model?.cloneNode(true) as HTMLElement;
			button.dataset.pageReadingTarget = String(index);
			(button.firstElementChild as HTMLElement).textContent = segment.text.replace(/\.$/, '');
			return button;
		}),
	);
	(bar.querySelector('.page-reading-sections') as HTMLElement).hidden = headings.length === 0;
}

function startPicking(): void {
	const region = root();
	if (!region) return;
	part('pick')?.setAttribute('aria-pressed', 'true');
	if (bar) bar.dataset.pageReadingPicking = '';
	region.dataset.readAloudPicking = '';
	document.addEventListener('click', onPick, true);
	document.addEventListener('keydown', onEscape, true);
}

function stopPicking(): void {
	part('pick')?.setAttribute('aria-pressed', 'false');
	if (bar) delete bar.dataset.pageReadingPicking;
	const region = root();
	if (region) delete region.dataset.readAloudPicking;
	document.removeEventListener('click', onPick, true);
	document.removeEventListener('keydown', onEscape, true);
}

function onPick(event: MouseEvent): void {
	const region = root();
	const target = event.target as Element;
	if (!region?.contains(target)) return;
	event.preventDefault();
	event.stopPropagation();
	void read(target);
}

function onEscape(event: KeyboardEvent): void {
	if (event.key !== 'Escape') return;
	event.preventDefault();
	event.stopPropagation();
	stopPicking();
	part('pick')?.focus();
}

function selectedBlock(): Element | null {
	const selection = document.getSelection();
	if (!selection || selection.isCollapsed || !selection.anchorNode) return null;
	const node = selection.anchorNode;
	const element = node.nodeType === 1 ? (node as Element) : node.parentElement;
	return element && root()?.contains(element) ? element : null;
}
