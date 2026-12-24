import { type Counted, count } from './count';
import CountWorker from './count.worker?worker';

const SMALL_FILE_BYTES = 64 * 1024;
const LONGEST_COUNT_MS = 120_000;
const GLOSSARY_WAIT_MS = 3000;

const element = <T extends HTMLElement>(id: string) => document.querySelector<T>(`#${id}`) as T;
const [status, result, echo, meaning] = ['status', 'result', 'echo', 'meaning'].map((id) => element(id));
const search = element<HTMLInputElement>('search');
const picker = element<HTMLInputElement>('file');

let current: AbortController | null = null;

function countElsewhere(file: File, stop: AbortSignal): Promise<Counted> {
	return new Promise((resolve, reject) => {
		const worker = new CountWorker();
		const timer = setTimeout(() => reject(new Error('Counting took too long.')), LONGEST_COUNT_MS);
		stop.addEventListener('abort', () => {
			clearTimeout(timer);
			worker.terminate();
		});
		worker.onmessage = ({ data }) => (data.counted ? resolve(data.counted) : reject(new Error(data.reason)));
		worker.onerror = (event) => {
			event.preventDefault();
			reject(new Error('The file could not be counted.'));
		};
		worker.postMessage(file);
	});
}

function stopCounting(): boolean {
	const running = current;
	current = null;
	running?.abort();
	return running !== null;
}

async function countFile(file: File): Promise<void> {
	stopCounting();
	const run = new AbortController();
	current = run;
	result.textContent = '';
	status.textContent = `Counting ${file.name}`;
	const show = (state: string, text = '') => {
		if (current !== run) return;
		stopCounting();
		result.textContent = text;
		status.textContent = state;
	};
	try {
		const counted = await (file.size <= SMALL_FILE_BYTES ? count(file) : countElsewhere(file, run.signal));
		show(`Done: ${file.name}`, JSON.stringify(counted));
	} catch (error) {
		show(`Failed: ${error instanceof TypeError ? 'The file is not UTF-8 text.' : (error as Error).message}`);
	}
}

picker.addEventListener('change', () => {
	const file = picker.files?.[0];
	picker.value = '';
	if (file) void countFile(file);
});
element('cancel').addEventListener('click', () => {
	if (stopCounting()) status.textContent = 'Cancelled';
});

let glossary = new Map<string, string>();
let asked = false;
const explain = () => {
	meaning.textContent = glossary.get(search.value.trim()) ?? '';
};
async function loadGlossary(): Promise<void> {
	if (asked) return;
	asked = true;
	try {
		const response = await fetch('/glossary.json');
		if (response.ok) glossary = new Map(Object.entries(await response.json()));
		explain();
	} catch {}
}
search.addEventListener('input', () => {
	echo.textContent = search.value;
	explain();
});
search.addEventListener('focus', loadGlossary, { once: true });
addEventListener('load', () => {
	if (typeof requestIdleCallback === 'function') requestIdleCallback(loadGlossary, { timeout: GLOSSARY_WAIT_MS });
	else setTimeout(loadGlossary, GLOSSARY_WAIT_MS / 2);
});
