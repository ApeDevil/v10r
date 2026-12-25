import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { brotliCompressSync, gzipSync } from 'node:zlib';
import { type Spread, spread } from '../break-even/statistics.ts';
import { expectedSheetDigest, NOTES_TEXT } from './task-script.ts';
import { localOrigin, readTrialLines, type ScriptRun, type TrialLine } from './trial-line.ts';

const runName = argument('run');
if (!runName || !/^[\w-]+$/.test(runName)) throw new Error('Name the run to report: --run <directory under results/>.');
const RESULTS = join('scripts/afs/playground-benchmark/results', runName);
const RAW = join(RESULTS, 'raw');
const SIZES = join(RAW, 'sizes.json');

type Totals = Record<string, [count: number, wire: number, body: number, gzip: number, brotli: number]>;
type CompactRun = ScriptRun & { totals: Totals; closedPanelWork?: number };
type CompactLine = Omit<TrialLine, 'runs'> & { runs: CompactRun[] };
interface FileSize {
	body: number;
	gzip: number;
	brotli: number;
}

function argument(name: string): string | undefined {
	const at = process.argv.indexOf(`--${name}`);
	return at === -1 ? undefined : process.argv[at + 1];
}

function isCode(kind: string) {
	return kind === 'script' || kind === 'style';
}

async function compact(from: string, origin: string) {
	const sizes: Record<string, FileSize> = existsSync(SIZES) ? JSON.parse(readFileSync(SIZES, 'utf-8')) : {};
	const files = readdirSync(from).filter((name) => name.endsWith('.jsonl'));
	const all = files.map((name) => ({ name, lines: readTrialLines(join(from, name)) }));
	const paths = new Set<string>();
	for (const { lines } of all)
		for (const line of lines) for (const run of line.runs) for (const request of run.requests) paths.add(request.path);
	for (const path of paths) {
		if (sizes[path]) continue;
		if (!path.startsWith('/')) continue;
		const address = new URL(path, origin);
		if (address.origin !== origin) continue;
		const response = await fetch(address);
		if (!response.ok) continue;
		const body = Buffer.from(await response.arrayBuffer());
		sizes[path] = {
			body: body.byteLength,
			gzip: gzipSync(body).byteLength,
			brotli: brotliCompressSync(body).byteLength,
		};
	}
	const unsized = new Set<string>();
	for (const { lines } of all)
		for (const line of lines)
			for (const run of line.runs)
				for (const request of run.requests) if (isCode(request.kind) && !sizes[request.path]) unsized.add(request.path);
	if (unsized.size > 0)
		throw new Error(
			`The origin does not serve ${unsized.size} measured code files, first ${[...unsized][0]}: serve the measured build.`,
		);
	writeFileSync(SIZES, `${JSON.stringify(Object.fromEntries(Object.entries(sizes).sort()), null, '\t')}\n`);

	const sheetFiles = new Set<string>();
	for (const { lines } of all)
		for (const line of lines)
			if (line.arm === 'A')
				for (const run of line.runs)
					for (const request of run.requests)
						if (request.window === 'P1' && request.kind === 'script')
							sheetFiles.add(request.path.split('/').at(-1) ?? '');

	for (const { name, lines } of all) {
		const out = lines.map((line): CompactLine => {
			const runs = line.runs.map((run): CompactRun => {
				const totals: Totals = {};
				for (const request of run.requests) {
					const key = `${request.window}|${request.kind}|${request.disposition.split(':')[0]}`;
					const size = sizes[request.path];
					totals[key] ??= [0, 0, 0, 0, 0];
					totals[key][0] += 1;
					totals[key][1] += request.wireBytes;
					totals[key][2] += request.bodyBytes;
					totals[key][3] += size?.gzip ?? 0;
					totals[key][4] += size?.brotli ?? 0;
				}
				const stacks = run.closedPanelStacks;
				return {
					...run,
					totals,
					requests: line.trial <= 3 ? run.requests : [],
					closedPanelWork: stacks
						? stacks.filter((stack) => [...sheetFiles].some((file) => file && stack.includes(file))).length
						: undefined,
					closedPanelStacks: stacks ? stacks.slice(0, line.trial === 1 ? 12 : 0) : null,
				};
			});
			return { ...line, runs };
		});
		writeFileSync(join(RAW, `${name}.gz`), gzipSync(out.map((line) => JSON.stringify(line)).join('\n')));
	}
}

const from = argument('from');
if (from) mkdirSync(RAW, { recursive: true });
if (from) await compact(from, localOrigin(argument('origin') ?? 'http://localhost:4180'));

const lines: CompactLine[] = readdirSync(RAW)
	.filter((name) => name.endsWith('.jsonl.gz'))
	.flatMap((name) => readTrialLines(join(RAW, name)) as unknown as CompactLine[]);

const good = lines.filter((line) => !line.fault);
const VIEWPORTS = [...new Set(good.map((line) => line.viewport))].sort().reverse();
const PROFILES = [...new Set(good.map((line) => line.profile))].sort();

interface Cell {
	line: CompactLine;
	run: CompactRun;
}

function cells(group: string, arm: string, profile: string, viewport: string, condition: string): Cell[] {
	return good
		.filter(
			(line) => line.group === group && line.arm === arm && line.profile === profile && line.viewport === viewport,
		)
		.flatMap((line) => line.runs.filter((run) => run.condition === condition).map((run) => ({ line, run })))
		.filter(({ run }) => run.problems.length === 0);
}

const GROUP_OF: Record<string, string> = { C0: 'session', C1: 'session', C2: 'return' };

function sumTotals(
	run: CompactRun,
	pick: (window: string, kind: string, disposition: string) => boolean,
	column: number,
) {
	let sum = 0;
	for (const [key, value] of Object.entries(run.totals)) {
		const [window, kind, disposition] = key.split('|');
		if (pick(window, kind, disposition)) sum += value[column];
	}
	return sum;
}

const kb = (bytes: number) => (bytes / 1024).toFixed(1);
const ms = (value: number) => (Math.abs(value) >= 100 ? value.toFixed(0) : value.toFixed(1));
const cell = (s: Spread) => (s.n === 0 ? 'n/a' : `${ms(s.median)} [${ms(s.min)}–${ms(s.max)}]`);
const iqr = (s: Spread) => (s.n === 0 ? '' : ms(s.q3 - s.q1));
const signed = (value: number, format: (v: number) => string = ms) =>
	`${value > 0 ? '+' : value < 0 ? '−' : ''}${format(Math.abs(value))}`;
const distinct = (values: number[]) => new Set(values).size;

const out: string[] = [];
const say = (...text: string[]) => out.push(...text);

const environment = good[0]?.environment;
const faults = lines.filter((line) => line.fault);
const invalid = good.flatMap((line) =>
	line.runs.filter((run) => run.problems.length > 0).map((run) => ({ line, run })),
);
say(
	`# Playground benchmark results of ${runName} (generated)`,
	'',
	'Generated by `bun run afs:playground:report -- --run <name>` from `raw/*.jsonl.gz` beside this file. Do not edit by hand; the reading of these numbers, the deviations and the recommendation are in [docs/afs/revalidation.md](../../../../../docs/afs/revalidation.md).',
	'',
	`Run: commit ${environment?.sha}, Chromium ${environment?.chromium}, Playwright ${environment?.playwright}, ${environment?.runtime}, ${environment?.os}, ${environment?.cpu} × ${environment?.cores}, seed ${environment?.seed}, ${environment?.nodeEnv}.`,
	'',
	`${lines.length} trials recorded: ${good.length} completed, ${faults.length} stopped by a runner fault, ${invalid.length} script runs voided by a validity check (X1–X4). Load average at trial start: median ${spread(good.map((line) => line.loadStart)).median.toFixed(2)}, maximum ${spread(good.map((line) => line.loadStart)).max.toFixed(2)} (bound ${(environment?.cores ?? 4) / 2}).`,
	'',
);
if (faults.length + invalid.length > 0) {
	say('| Voided or faulted | Arm | Profile | Viewport | Trial | Reason |', '|---|---|---|---|---|---|');
	for (const line of faults)
		say(
			`| ${line.group} | ${line.arm} | ${line.profile} | ${line.viewport} | ${line.trial} | ${line.fault?.replaceAll('\n', ' ').slice(0, 160)} |`,
		);
	for (const { line, run } of invalid)
		say(
			`| ${line.group} ${run.condition} | ${line.arm} | ${line.profile} | ${line.viewport} | ${line.trial} | ${run.problems.join('; ').slice(0, 160)} |`,
		);
	say('');
}

say(
	'## Bytes (N0)',
	'',
	'JS + CSS, compressed estimate: gzip at zlib\'s default level (6) of each observed body (inferred). Wire: bytes the browser reports for the page\'s own requests, headers included, from an uncompressed lab server (observed). "From network": requests that were not answered by a cache or the service worker.',
	'',
);
say(
	'| Condition | Viewport | Window | E JS+CSS KB gz | A JS+CSS KB gz | A − E | E requests | A requests | E wire KB | A wire KB | Identical over trials |',
	'|---|---|---|---|---|---|---|---|---|---|---|',
);
const deferrable: Record<string, number> = {};
const startupSaving: Record<string, number> = {};
for (const condition of ['C0', 'C1', 'C2'])
	for (const viewport of VIEWPORTS)
		for (const window of ['startup', 'session']) {
			const inWindow = (name: string) => window === 'session' || name === 'startup';
			const read = (arm: string) => {
				const set = cells(GROUP_OF[condition], arm, 'N0', viewport, condition);
				const networkOnly = condition !== 'C0';
				const code = set.map(({ run }) =>
					sumTotals(run, (w, k, d) => inWindow(w) && isCode(k) && (!networkOnly || d === 'network'), 3),
				);
				const requests = set.map(({ run }) =>
					sumTotals(run, (w, _k, d) => inWindow(w) && (!networkOnly || d === 'network'), 0),
				);
				const wire = set.map(({ run }) => sumTotals(run, (w) => inWindow(w), 1));
				return { code, requests, wire, n: set.length };
			};
			const e = read('E');
			const a = read('A');
			if (e.n === 0 || a.n === 0) continue;
			const eCode = spread(e.code).median;
			const aCode = spread(a.code).median;
			if (condition === 'C0' && window === 'startup') startupSaving[viewport] = eCode - aCode;
			say(
				`| ${condition}${condition === 'C0' ? '' : ' (from network)'} | ${viewport} | ${window} | ${kb(eCode)} | ${kb(aCode)} | ${signed(aCode - eCode, kb)} | ${spread(e.requests).median} | ${spread(a.requests).median} | ${kb(spread(e.wire).median)} | ${kb(spread(a.wire).median)} | code ${distinct(e.code) === 1 && distinct(a.code) === 1 ? 'yes' : 'no'}, all kinds ${distinct(e.wire) === 1 && distinct(a.wire) === 1 ? 'yes' : 'no'} (n ${e.n}/${a.n}) |`,
			);
		}
say('');
for (const viewport of VIEWPORTS) {
	const set = cells('session', 'A', 'N0', viewport, 'C0');
	deferrable[viewport] = spread(
		set.map(({ run }) => sumTotals(run, (w, k) => (w === 'T1' || w === 'P2') && isCode(k), 3)),
	).median;
	const first = spread(set.map(({ run }) => sumTotals(run, (w, k) => w === 'P1' && isCode(k), 3))).median;
	say(
		`Deferrable set (${viewport}): ${kb(deferrable[viewport])} KB gz (code fetched on first use of T1 and P2 in A). Cold startup saving: ${kb(startupSaving[viewport] ?? 0)} KB gz = ${(((startupSaving[viewport] ?? 0) / deferrable[viewport]) * 100).toFixed(0)} % of it. P1's own first-use code: ${kb(first)} KB gz.`,
		'',
	);
}

say(
	'### First-use and repeat-use requests in A (N0, C0, median per window)',
	'',
	'| Viewport | Window | Requests | JS+CSS KB gz | Wire KB | From network |',
	'|---|---|---|---|---|---|',
);
for (const viewport of VIEWPORTS)
	for (const window of ['P1', 'T1', 'P2', 'P1-repeat', 'T1-repeat']) {
		const set = cells('session', 'A', 'N0', viewport, 'C0');
		if (set.length === 0 || !set.some(({ run }) => run.activations[window])) continue;
		const of = (column: number, pick: (d: string) => boolean = () => true) =>
			spread(set.map(({ run }) => sumTotals(run, (w, _k, d) => w === window && pick(d), column))).median;
		say(`| ${viewport} | ${window} | ${of(0)} | ${kb(of(3))} | ${kb(of(1))} | ${of(0, (d) => d === 'network')} |`);
	}
say('');

say(
	'### What the lab server saw per script run (N0, median)',
	'',
	'File requests answered by the server during one run of the task script, service-worker fetches included; function invocations in the same span.',
	'',
	'| Condition | Viewport | E files | A files | E functions | A functions |',
	'|---|---|---|---|---|---|',
);
for (const condition of ['C0', 'C1', 'C2'])
	for (const viewport of VIEWPORTS) {
		const read = (arm: string, key: 'files' | 'functions') =>
			spread(
				cells(GROUP_OF[condition], arm, 'N0', viewport, condition).flatMap(({ run }) =>
					run.server.session ? [run.server.session[key]] : [],
				),
			).median;
		say(
			`| ${condition} | ${viewport} | ${read('E', 'files')} | ${read('A', 'files')} | ${read('E', 'functions')} | ${read('A', 'functions')} |`,
		);
	}
say('');

type Reader = (run: CompactRun) => number | null | undefined;
const TIME_METRICS: Array<[string, Reader]> = [
	['shell ready', (run) => run.moments.shellReady],
	['first contentful paint', (run) => (run.moments.fcp >= 0 ? run.moments.fcp : null)],
	['startup task time', (run) => run.startup.taskMs],
	['startup script time', (run) => run.startup.scriptMs],
	['startup long-task excess', (run) => run.startup.longExcessMs],
	['first activation P1', (run) => run.activations.P1?.latencyMs],
	['first activation T1', (run) => run.activations.T1?.latencyMs],
	['first activation P2', (run) => run.activations.P2?.latencyMs],
	['first activation P2 with its preview', (run) => run.activations['P2-complete']?.latencyMs],
	['repeat activation P1 (S9)', (run) => run.activations['P1-repeat']?.latencyMs],
	['repeat activation T1 (S9)', (run) => run.activations['T1-repeat']?.latencyMs],
];

function values(set: Cell[], read: Reader): number[] {
	return set
		.map(({ run }) => read(run))
		.filter((value): value is number => typeof value === 'number' && !Number.isNaN(value));
}

function noiseFloor(profile: string, viewport: string, condition: string, read: Reader, group = 'session'): number {
	const base = condition === 'C2' ? 'C0' : condition;
	const e = spread(values(cells(group, 'E', profile, viewport, base), read));
	const e2 = spread(values(cells(group, 'E2', profile, viewport, base), read));
	if (e.n === 0) return Number.NaN;
	return Math.max(e2.n === 0 ? 0 : Math.abs(e.median - e2.median), 0.05 * Math.abs(e.median));
}

const verdicts: Record<string, string[]> = {};
const note = (target: string, text: string) => {
	const list = verdicts[target] ?? [];
	list.push(text);
	verdicts[target] = list;
};

say(
	'## Times',
	'',
	'Median [min–max] in milliseconds, interquartile range beside it. Noise floor: the larger of |median E − median E2| (two interleaved eager arms) and 5 % of the E median; for C2 the C0 floor of the same profile and viewport. N1 is simulated (150 ms latency, 1.6 Mbit/s down, 4× CPU).',
	'',
);
for (const profile of PROFILES)
	for (const viewport of VIEWPORTS)
		for (const condition of ['C0', 'C1', 'C2']) {
			const e = cells(GROUP_OF[condition], 'E', profile, viewport, condition);
			const a = cells(GROUP_OF[condition], 'A', profile, viewport, condition);
			if (e.length === 0 || a.length === 0) continue;
			say(
				`### ${profile} · ${viewport} · ${condition} (n = ${e.length} E, ${a.length} A)`,
				'',
				'| Metric | E | IQR | A | IQR | A − E | Noise floor | Reading |',
				'|---|---|---|---|---|---|---|---|',
			);
			for (const [name, read] of TIME_METRICS) {
				const se = spread(values(e, read));
				const sa = spread(values(a, read));
				if (se.n === 0 || sa.n === 0) continue;
				const floor = noiseFloor(profile, viewport, condition, read);
				const delta = sa.median - se.median;
				const reading =
					Math.abs(delta) <= floor ? 'within noise' : delta < 0 ? 'A faster beyond noise' : 'A slower beyond noise';
				say(
					`| ${name} | ${cell(se)} | ${iqr(se)} | ${cell(sa)} | ${iqr(sa)} | ${signed(delta)} | ±${ms(floor)} | ${reading} |`,
				);
				const where = `${profile} ${viewport} ${condition}`;
				if (name === 'shell ready' && condition === 'C0')
					note(
						'M3',
						`${where}: ${signed(delta)} ms, floor ±${ms(floor)}: ${delta <= 0 || Math.abs(delta) <= floor ? 'pass' : 'REGRESSION'}`,
					);
				if (name.startsWith('first activation') && condition === 'C0') {
					const bound = profile === 'N0' ? 100 : 300;
					note(
						'M4',
						`${where} ${name.slice(17)}: ${signed(delta)} ms (bound ${bound}): ${delta <= bound ? 'pass' : 'REGRESSION'}`,
					);
				}
				if (name.startsWith('repeat activation') && condition === 'C0')
					note(
						'M5',
						`${where} ${name.slice(18)} latency: ${signed(delta)} ms, floor ±${ms(floor)}: ${delta <= floor ? 'within noise or faster' : 'SLOWER BEYOND NOISE'}`,
					);
				if (name.startsWith('first activation') && condition !== 'C0')
					note(
						'M5',
						`${where} ${name.slice(17)} latency: ${signed(delta)} ms, floor ±${ms(floor)}: ${delta <= floor ? 'within noise or faster' : 'SLOWER BEYOND NOISE'}`,
					);
			}
			say('');
		}

say(
	'## Repeat use: code requests from the network (M5)',
	'',
	'| Profile | Viewport | Where | A runs | Runs with a code request from the network | Paths |',
	'|---|---|---|---|---|---|',
);
for (const profile of PROFILES)
	for (const viewport of VIEWPORTS)
		for (const [where, condition, pick] of [
			['S9 reopen (C0)', 'C0', (w: string) => w === 'P1-repeat' || w === 'T1-repeat'],
			['C1 reload, whole script', 'C1', () => true],
			['C2 return visit, whole script', 'C2', () => true],
		] as const) {
			const recorded = cells(GROUP_OF[condition], 'A', profile, viewport, condition);
			if (recorded.length === 0) continue;
			const set =
				condition === 'C0'
					? recorded.filter(({ run }) => run.activations['P1-repeat'] && run.activations['T1-repeat'])
					: recorded;
			if (set.length === 0) {
				say(`| ${profile} | ${viewport} | ${where} | 0 | not run | not run |`);
				note('M5', `${profile} ${viewport} ${where}: not run`);
				continue;
			}
			const hits = set.filter(({ run }) => sumTotals(run, (w, k, d) => pick(w) && isCode(k) && d === 'network', 0) > 0);
			const paths = new Set(
				hits.flatMap(({ run }) =>
					run.requests
						.filter((r) => pick(r.window) && isCode(r.kind) && r.disposition === 'network')
						.map((r) => r.path),
				),
			);
			say(
				`| ${profile} | ${viewport} | ${where} | ${set.length} | ${hits.length} | ${[...paths].slice(0, 4).join(', ') || 'none'} |`,
			);
			note(
				'M5',
				`${profile} ${viewport} ${where}: ${hits.length} of ${set.length} runs refetched code: ${hits.length === 0 ? 'pass' : 'REGRESSION'}`,
			);
		}
say('');

say(
	'## Idle work (full-length windows: S1 10 s, S8 10 s, S10 30 s; N0, C0)',
	'',
	"Task and script time from the browser's own counters; timer fires, animation frames and observer callbacks from the injected recorder (recorder arm only); server requests from the lab server.",
	'',
);
for (const viewport of VIEWPORTS) {
	const head = (arm: string) => cells('full-head', arm, 'N0', viewport, 'C0');
	const rec = (arm: string) => cells('full-recorder', arm, 'N0', viewport, 'C0');
	if (head('E').length === 0) continue;
	say(
		`### ${viewport} (n = ${head('E').length} E, ${head('A').length} A; recorder n = ${rec('E').length}/${rec('A').length})`,
		'',
		'| Window | Metric | E | A | A − E | Noise floor | Reading |',
		'|---|---|---|---|---|---|---|',
	);
	for (const window of ['S1', 'S8', 'S10']) {
		const rows: Array<[string, Reader, 'head' | 'rec']> = [
			['task ms', (run) => run.idle[window]?.taskMs, 'head'],
			['script ms', (run) => run.idle[window]?.scriptMs, 'head'],
			['style recalculations', (run) => run.idle[window]?.styles, 'head'],
			['server requests', (run) => run.idle[window]?.serverFiles, 'head'],
			['page requests', (run) => sumTotals(run, (w) => w === window, 0), 'head'],
			['timers created', (run) => run.idle[window]?.timersCreated, 'rec'],
			['timer fires', (run) => run.idle[window]?.timerFires, 'rec'],
			['animation frames', (run) => run.idle[window]?.frames, 'rec'],
			['observer callbacks', (run) => run.idle[window]?.observerCallbacks, 'rec'],
		];
		for (const [name, read, source] of rows) {
			const pick = source === 'head' ? head : rec;
			const se = spread(values(pick('E'), read));
			const sa = spread(values(pick('A'), read));
			if (se.n === 0 || sa.n === 0) continue;
			const floor = source === 'head' ? noiseFloor('N0', viewport, 'C0', read, 'full-head') : Number.NaN;
			const delta = sa.median - se.median;
			const reading = Number.isNaN(floor)
				? delta === 0
					? 'equal'
					: delta < 0
						? 'A lower'
						: 'A higher'
				: Math.abs(delta) <= floor
					? 'within noise'
					: delta < 0
						? 'A lower beyond noise'
						: 'A higher beyond noise';
			say(
				`| ${window} | ${name} | ${cell(se)} | ${cell(sa)} | ${signed(delta)} | ${Number.isNaN(floor) ? 'n/a' : `±${ms(floor)}`} | ${reading} |`,
			);
			if (window !== 'S8' && (name === 'task ms' || name === 'page requests' || name === 'timer fires'))
				note('M6', `${viewport} ${window} ${name}: E ${ms(se.median)}, A ${ms(sa.median)}: ${reading}`);
		}
	}
	const heap = (arm: string) => spread(values(head(arm), (run) => run.heapKb));
	say(
		'',
		`JS heap after a forced collection at the end of the script (observed, indicative, whole page): E ${heap('E').median.toFixed(0)} KB, A ${heap('A').median.toFixed(0)} KB.`,
		'',
	);
}

say(
	'## Recorder and inspector overhead (N0, C0, full-length windows)',
	'',
	'Recorder overhead = recorder arm − plain arm; inspector overhead = inspector arm − plain arm, same variant.',
	'',
	'| Viewport | Variant | Metric | Plain | With recorder | Δ | With inspector | Δ |',
	'|---|---|---|---|---|---|---|---|',
);
for (const viewport of VIEWPORTS)
	for (const arm of ['E', 'A']) {
		const plain = cells('full-head', arm, 'N0', viewport, 'C0');
		const recorder = cells('full-recorder', arm, 'N0', viewport, 'C0');
		const inspector = cells('full-inspector', arm, 'N0', viewport, 'C0');
		if (plain.length === 0) continue;
		const rows: Array<[string, Reader, boolean]> = [
			['startup requests', (run) => sumTotals(run, (w) => w === 'startup', 0), false],
			['startup JS+CSS KB gz', (run) => sumTotals(run, (w, k) => w === 'startup' && isCode(k), 3) / 1024, false],
			['session JS+CSS KB gz', (run) => sumTotals(run, (_w, k) => isCode(k), 3) / 1024, false],
			['shell ready ms', (run) => run.moments.shellReady, true],
			['first activation P1 ms', (run) => run.activations.P1?.latencyMs, true],
			['first activation T1 ms', (run) => run.activations.T1?.latencyMs, true],
			['first activation P2 ms', (run) => run.activations.P2?.latencyMs, true],
			['idle S1 task ms', (run) => run.idle.S1?.taskMs, true],
			['idle S10 task ms', (run) => run.idle.S10?.taskMs, true],
			['heap KB', (run) => run.heapKb, false],
		];
		for (const [name, read] of rows) {
			const p = spread(values(plain, read));
			const r = spread(values(recorder, read));
			const i = spread(values(inspector, read));
			const percent = (s: Spread) =>
				s.n === 0
					? 'n/a'
					: `${signed(s.median - p.median)} (${p.median === 0 ? 'n/a' : `${signed(((s.median - p.median) / p.median) * 100, (v) => v.toFixed(0))} %`})`;
			say(
				`| ${viewport} | ${arm} | ${name} | ${ms(p.median)} | ${r.n ? ms(r.median) : 'n/a'} | ${percent(r)} | ${i.n ? ms(i.median) : 'n/a'} | ${percent(i)} |`,
			);
		}
	}
say('');

say(
	'## Shortened idle windows: effect on the timed metrics (N0, C0, desktop and phone)',
	'',
	"The 15-trial timing runs use short idle windows (0.5 s, 1 s, 1 s); the full-length runs above use the protocol's windows. Same metric, both ways.",
	'',
	'| Viewport | Variant | Metric | Short idle (n) | Full idle (n) |',
	'|---|---|---|---|---|',
);
for (const viewport of VIEWPORTS)
	for (const arm of ['E', 'A'])
		for (const [name, read] of TIME_METRICS.filter(
			([metric]) => metric === 'shell ready' || metric.includes('activation'),
		)) {
			const short = spread(values(cells('session', arm, 'N0', viewport, 'C0'), read));
			const full = spread(values(cells('full-head', arm, 'N0', viewport, 'C0'), read));
			if (short.n === 0 || full.n === 0) continue;
			say(`| ${viewport} | ${arm} | ${name} | ${ms(short.median)} (${short.n}) | ${ms(full.median)} (${full.n}) |`);
		}
say('');

const allRuns = good.filter((line) => line.runs.length > 0).flatMap((line) => line.runs.map((run) => ({ line, run })));
const digest = (key: string) => [...new Set(allRuns.map(({ run }) => run.digests[key]).filter(Boolean))];
const byArm = (arm: 'E' | 'A', read: (run: CompactRun) => boolean | null) => {
	const set = allRuns.filter(
		({ line, run }) => (arm === 'A' ? line.arm === 'A' : line.arm !== 'A') && read(run) !== null,
	);
	return `${set.filter(({ run }) => read(run)).length}/${set.length}`;
};
const scenario = (group: string, arm: string) => good.filter((line) => line.group === group && line.arm === arm);
const count = (group: string, arm: string, test: (outcome: Record<string, unknown>) => boolean) => {
	const set = scenario(group, arm).filter((line) => !('skipped' in (line.outcome ?? {})));
	return `${set.filter((line) => test(line.outcome ?? {})).length}/${set.length}`;
};

const closedOn = [...new Set(allRuns.filter(({ run }) => run.disposed).map(({ line }) => line.viewport))].sort();
say('## Gates', '', '| Gate | E | A | Evidence |', '|---|---|---|---|');
const expected = expectedSheetDigest();
say(
	`| G1 state digest after S7, S9; notes text at S6 and at the end | ${byArm('E', (run) => run.digests.S7 === expected && (run.digests.S9 ?? expected) === expected && run.digests.notesAtS6 === NOTES_TEXT && run.digests.notesAtEnd === NOTES_TEXT)} | ${byArm('A', (run) => run.digests.S7 === expected && (run.digests.S9 ?? expected) === expected && run.digests.notesAtS6 === NOTES_TEXT && run.digests.notesAtEnd === NOTES_TEXT)} | every script run under C0, C1, C2, against the digest derived from the fixture and the task's two edits (\`${expected}\`); observed \`${digest('S7').join(', ')}\` (S7), \`${digest('S9').join(', ')}\` (S9). The script applies its edits again under C1 and C2, so restoration is the next row |`,
);
say(
	`| G1 saved state restored before any new edit, after a reload and after a relaunch | ${count('restored-state', 'E', (o) => o.sheetAfterReload === expected && o.notesAfterReload === NOTES_TEXT && o.sheetAfterRelaunch === expected && o.notesAfterRelaunch === NOTES_TEXT)} | ${count('restored-state', 'A', (o) => o.sheetAfterReload === expected && o.notesAfterReload === NOTES_TEXT && o.sheetAfterRelaunch === expected && o.notesAfterRelaunch === NOTES_TEXT)} | restored-state scenario: sheet digest and notes text read on opening |`,
);
const catalogs = (arm: 'E' | 'A') =>
	[
		...new Set(
			allRuns
				.filter(({ line }) => (arm === 'A') === (line.arm === 'A'))
				.map(
					({ line, run }) =>
						`${line.viewport}: ${run.catalog.aria.replaceAll('\n', ' ⏎ ')} :: ${run.catalog.declared.map((d) => `${d.id}=${d.label}[${d.via.join('+')}]`).join('; ')}`,
				),
		),
	].sort();
const sameCatalog = JSON.stringify(catalogs('E')) === JSON.stringify(catalogs('A'));
say(
	`| G2 discoverability parity | catalog sets ${catalogs('E').length} | ${sameCatalog ? 'equal to E' : 'DIFFERENT'}; tool command shown before its code: ${byArm('A', (run) => run.catalog.toolShownBeforeItsCode)} | accessibility snapshot of the catalog and \`declared\` events, every run |`,
);
say(
	`| G3 failure and retry | n/a (${count('failure', 'E', (o) => o.aborted === 0 && o.errorShown === false)} had no request to refuse) | error shown ${count('failure', 'A', (o) => o.errorShown === true)}, opened on Retry ${count('failure', 'A', (o) => o.retryOpened === true)}, no reload ${count('failure', 'A', (o) => o.reloads === 0)}, P1 edit kept ${count('failure', 'A', (o) => o.sheetEditKept === true)}, one mount ${count('failure', 'A', (o) => o.notesMounts === 1)} | failure scenario |`,
);
say(
	`| G4 no work after close | openWork 0 and no work-started after disposed: ${byArm('E', (run) => (run.disposed ? run.disposed.openWork === 0 && run.disposed.workAfterDispose === 0 && run.disposed.started === run.disposed.stopped : null))}; recorded callbacks from P1's files in S8: ${byArm('E', (run) => (run.closedPanelWork === undefined ? null : run.closedPanelWork === 0))} runs with none | ${byArm('A', (run) => (run.disposed ? run.disposed.openWork === 0 && run.disposed.workAfterDispose === 0 && run.disposed.started === run.disposed.stopped : null))}; ${byArm('A', (run) => (run.closedPanelWork === undefined ? null : run.closedPanelWork === 0))} runs with none | supply log in every run that closed the panel (${closedOn.join(', ')}); recorder stacks in the recorder arm |`,
);
say(
	`| G5 offline after a return visit | loaded units open ${count('offline', 'E', (o) => o.sheetOpened === true && o.toolOpened === true && o.editKept === true)}; never-loaded P2 opens ${count('offline', 'E', (o) => o.notesOpened === true)} | loaded units open ${count('offline', 'A', (o) => o.sheetOpened === true && o.toolOpened === true && o.editKept === true)}; never-loaded P2 (or its preview, where only that is loaded on use) shows the error state ${count('offline', 'A', (o) => o.notesErrorShown === true && o.notesOpened === false)}, \`online: false\` ${count('offline', 'A', (o) => o.failedOnline === false)} | offline scenario (server stopped and browser offline) |`,
);
say('');

say('## Scenarios', '', '| Scenario | Arm | Profile | Viewport | n | Outcome |', '|---|---|---|---|---|---|');
for (const group of ['failure', 'rapid-switch', 'close-before-arrival', 'restored-state', 'offline', 'stale-build'])
	for (const profile of PROFILES)
		for (const viewport of VIEWPORTS)
			for (const arm of ['E', 'A']) {
				const set = scenario(group, arm).filter((line) => line.profile === profile && line.viewport === viewport);
				if (set.length === 0) continue;
				const summary = new Map<string, number>();
				for (const line of set) {
					const outcome = { ...(line.outcome ?? {}) } as Record<string, unknown>;
					if (typeof outcome.switchMs === 'number')
						outcome.switchMs = `${Math.round((outcome.switchMs as number) / 20) * 20}±10`;
					delete outcome.offlineRequests;
					delete outcome.notesEvents;
					delete outcome.firstInstanceEvents;
					if (typeof outcome.notesFailureReason === 'string')
						outcome.notesFailureReason = (outcome.notesFailureReason as string).replace(
							/http\S+\/([^/]+?)\.[\w-]+\.(css|js)/,
							'$1.$2',
						);
					const text = Object.entries(outcome)
						.map(([key, value]) => `${key} ${JSON.stringify(value)}`)
						.join(', ');
					summary.set(text, (summary.get(text) ?? 0) + 1);
				}
				say(
					`| ${group} | ${arm} | ${profile} | ${viewport} | ${set.length} | ${[...summary].map(([text, n]) => `${n}×: ${text}`).join(' · ')} |`,
				);
			}
say('');

say(
	'## Producer cross-check',
	'',
	"The playground's own `code-settled` sizes against the probe's network record for the same window (A, N0, C0, wire bytes).",
	'',
	'| Viewport | Unit | Producer transfer (median) | Probe wire (median) | Agree |',
	'|---|---|---|---|---|',
);
for (const viewport of VIEWPORTS)
	for (const [unit, window] of [
		['code:sheet-panel', 'P1'],
		['code:column-summary-tool', 'T1'],
		['code:document-panel', 'P2'],
	] as const) {
		const set = cells('session', 'A', 'N0', viewport, 'C0');
		const producer = spread(
			set
				.map(
					({ run }) =>
						run.supplyCode.find((settle) => settle.unit === unit && settle.bytes)?.bytes?.transfer ?? Number.NaN,
				)
				.filter((v) => !Number.isNaN(v)),
		).median;
		const probe = spread(set.map(({ run }) => sumTotals(run, (w) => w === window, 1))).median;
		say(
			`| ${viewport} | ${unit} | ${producer} | ${probe} | ${producer === probe ? 'yes' : `no (${signed(producer - probe, (v) => String(v))} B)`} |`,
		);
	}
say('');

say('## Targets against measurement.md §8', '');
for (const viewport of VIEWPORTS) {
	const saving = startupSaving[viewport] ?? 0;
	const share = saving / deferrable[viewport];
	note(
		'M1',
		`${viewport}: A lower by ${kb(saving)} KB gz (needs ≥ 5), ${(share * 100).toFixed(0)} % of the deferrable set (needs ≥ 80): ${saving >= 5 * 1024 && share >= 0.8 ? 'success' : saving > 0 ? 'partial or inconclusive' : 'REGRESSION'}`,
	);
	const total = (arm: string) =>
		spread(cells('session', arm, 'N0', viewport, 'C0').map(({ run }) => sumTotals(run, () => true, 1))).median;
	const code = (arm: string) =>
		spread(cells('session', arm, 'N0', viewport, 'C0').map(({ run }) => sumTotals(run, (_w, k) => isCode(k), 3)))
			.median;
	note(
		'M2',
		`${viewport}: session wire bytes A/E = ${(total('A') / total('E')).toFixed(3)}; session JS+CSS gz A/E = ${(code('A') / code('E')).toFixed(3)} (bound 1.10): ${total('A') <= total('E') * 1.1 ? 'pass' : 'REGRESSION'}`,
	);
}
for (const target of ['M1', 'M2', 'M3', 'M4', 'M5', 'M6']) {
	say(`**${target}**`, '');
	for (const text of verdicts[target] ?? ['no data']) say(`- ${text}`);
	say('');
}

writeFileSync(join(RESULTS, 'report.md'), `${out.join('\n')}\n`);
console.log(`${lines.length} trials → ${join(RESULTS, 'report.md')}`);
