import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { localToWorld } from '#lib/holograms/hologram-placement.ts';
import { type HologramTalk, stillOf } from '#lib/holograms/hologram-talk.ts';
import { penAt, talkFrame } from '#lib/holograms/talk-timeline.ts';
import { type Composition, FEATURE_IDS, SUPPLY_BEATS } from './adaptive-feature-supply-talk.ts';
import { VELO_TALK_IDS, type VeloWords, veloTalk } from './velo-talks.ts';
import de from './velo-words.de.json';
import en from './velo-words.en.json';
import ru from './velo-words.ru.json';

const WORDS: Record<string, VeloWords> = { en, de, ru };
const COMPOSITIONS: Composition[] = ['wide', 'tall'];
const TALKS = COMPOSITIONS.flatMap((composition) =>
	VELO_TALK_IDS.flatMap((id) =>
		(id === 'supply' ? FEATURE_IDS : (['charts'] as const)).map((feature) => ({
			name: `${id} ${feature} ${composition}`,
			talk: veloTalk(id, en, feature, composition),
		})),
	),
);

const shape = (value: unknown): unknown =>
	typeof value === 'object' && value
		? Object.fromEntries(Object.entries(value).map(([key, inner]) => [key, shape(inner)]))
		: typeof value;

const presence = (talk: HologramTalk, id: string, seconds: number) => {
	const { states, placements } = talkFrame(talk, seconds);
	const [state, place] = [states.get(id), placements.get(id)];
	return (state?.drawn ?? 0) * (place?.opacity ?? 0) * (1 - (place?.erased ?? 0));
};
const endOf = (talk: HologramTalk, beat: string) => (talk.beats.find((b) => b.id === beat)?.end ?? 0) - 0.01;

describe('Velo talks', () => {
	it.each(Object.keys(WORDS))('has the same words in %s', (locale) => {
		expect(shape(WORDS[locale])).toEqual(shape(en));
	});

	it.each(TALKS)('$name: every gesture finds its hologram and the stage is empty at the end', ({ talk }) => {
		const ids = new Set(talk.holograms.map(({ id }) => id));
		expect(ids.size).toBe(talk.holograms.length);
		for (const gesture of talk.gestures) {
			const targets = 'targets' in gesture ? gesture.targets : 'target' in gesture ? [gesture.target] : [];
			for (const target of targets) expect(ids).toContain(target);
		}
		expect(talkFrame(talk, talk.seconds).cue.pointing).toBe(false);
		for (const { id, shape } of talk.holograms)
			if (shape.kind !== 'group' && !id.startsWith('title') && !id.startsWith('thought'))
				expect(presence(talk, id, talk.seconds), id).toBeLessThan(0.001);
	});

	it.each(TALKS)('$name: a line drawn by hand grows exactly at the pointer light', ({ talk }) => {
		let checked = 0;
		for (const gesture of talk.gestures) {
			if (gesture.do !== 'draw' || gesture.byHand === false) continue;
			const hologram = talk.holograms.find(({ id }) => id === gesture.target);
			if (!hologram) throw new Error(gesture.target);
			for (const share of [0.1, 0.3, 0.5]) {
				const { states, placements, cue } = talkFrame(talk, gesture.at + gesture.for * share);
				const place = placements.get(gesture.target);
				if (!place || !cue.tip) throw new Error(`${gesture.target} is drawn without the pointer`);
				const pen = localToWorld(place, penAt(hologram, states.get(gesture.target)?.drawn ?? 0));
				for (const axis of [0, 1, 2]) expect(cue.tip[axis]).toBeCloseTo(pen[axis], 5);
				checked++;
			}
		}
		expect(checked).toBeGreaterThan(5);
	});

	it.each(TALKS)('$name: the pointer light never jumps', ({ talk }) => {
		const step = 1 / 60;
		let last = talkFrame(talk, 0).cue;
		for (let seconds = step; seconds < talk.seconds; seconds += step) {
			const { cue } = talkFrame(talk, seconds);
			if (
				cue.tip &&
				last.tip &&
				cue.hold === 1 &&
				last.hold === 1 &&
				!talk.shots.some(({ at }) => at > seconds - step && at <= seconds)
			)
				expect(Math.hypot(...cue.tip.map((v, i) => v - (last.tip?.[i] ?? 0))), `at ${seconds}`).toBeLessThan(0.09);
			last = cue;
		}
	});

	it('is a pure value: the same moment gives the same picture in any order', () => {
		const talk = veloTalk('supply', en, 'maps', 'wide');
		const forward = talkFrame(talk, 30);
		talkFrame(talk, 5);
		expect(talkFrame(talk, 30)).toEqual(forward);
	});
});

describe('Velo as an actor', () => {
	const file = readFileSync(new URL('./velo.glb', import.meta.url));
	const { animations, accessors, nodes } = JSON.parse(file.toString('utf8', 20, 20 + file.readUInt32LE(12))) as {
		animations: { name: string; extras: { loop: boolean }; samplers: { input: number }[] }[];
		accessors: { max?: number[] }[];
		nodes: { name: string }[];
	};
	const movements = new Map(
		animations.map(({ name, extras, samplers }) => [
			name,
			{ loop: extras.loop, seconds: Math.max(...samplers.map(({ input }) => accessors[input].max?.[0] ?? 0)) },
		]),
	);

	it.each(TALKS)('$name: every movement exists and ends before the next one begins', ({ talk }) => {
		for (const [index, { clip, at, from = 0 }] of talk.acts.entries()) {
			const movement = movements.get(clip);
			expect(movement, clip).toBeDefined();
			const next = talk.acts[index + 1];
			if (!next || !movement || movement.loop) continue;
			expect(next.at - at + from, `${clip} is cut short`).toBeGreaterThan(movement.seconds - 0.12);
		}
	});

	it.each(TALKS)('$name: every place that carries a hologram is a part of him', ({ talk }) => {
		const parts = new Set(nodes.map(({ name }) => name));
		for (const gesture of talk.gestures) if (gesture.do === 'ride') expect(parts).toContain(gesture.socket);
	});
});

describe('Adaptive Feature Supply as a talk', () => {
	it.each(FEATURE_IDS)('copies %s and leaves every original on the server', (feature) => {
		const talk = veloTalk('supply', en, feature, 'wide');
		for (const id of FEATURE_IDS) {
			expect(presence(talk, `server.${id}`, endOf(talk, 'server'))).toBeGreaterThan(0.9);
			for (const beat of ['copy', 'flight', 'run', 'reopen'])
				expect(presence(talk, `server.${id}`, endOf(talk, beat))).toBeGreaterThan(0.4);
		}
		expect(presence(talk, `server.${feature}`, endOf(talk, 'reopen'))).toBe(1);
	});

	it('names every feature in the browser before any code travels', () => {
		const talk = veloTalk('supply', en, 'charts', 'wide');
		const before = endOf(talk, 'browser');
		for (const id of FEATURE_IDS) expect(presence(talk, `browser.entry.${id}`, before)).toBe(1);
		expect(presence(talk, 'copy', before)).toBe(0);
		expect(presence(talk, 'opened.0', before)).toBe(0);
	});

	it('opens it again without a request or another copy', () => {
		const talk = veloTalk('supply', en, 'charts', 'wide');
		const { start, end } = talk.beats.find(({ id }) => id === 'reopen') ?? { start: 0, end: 0 };
		for (let seconds = start; seconds < end; seconds += 0.1)
			for (const id of ['request', 'copy'])
				expect(presence(talk, id, seconds), `${id} at ${seconds}`).toBeLessThan(0.001);
		expect(presence(talk, 'opened', end - 0.01)).toBe(1);
		expect(presence(talk, 'loaded', end - 0.01)).toBe(1);
	});

	it('offers one readable still for each beat', () => {
		const talk = veloTalk('supply', en, 'charts', 'tall');
		for (const [index, id] of SUPPLY_BEATS.entries()) {
			const moment = stillOf(talk, index);
			expect(talkFrame(talk, moment).beat).toBe(index);
			expect(talkFrame(talk, moment).shot.shot.at, id).toBeLessThanOrEqual(moment);
		}
	});

	it('names the chosen feature in the captions', () => {
		for (const words of Object.values(WORDS))
			for (const feature of FEATURE_IDS) {
				const talk = veloTalk('supply', words, feature, 'wide');
				expect(talk.beats.some(({ caption }) => caption.includes(words.supply.features[feature]))).toBe(true);
				expect(JSON.stringify(talk)).not.toContain('{feature}');
			}
	});
});
