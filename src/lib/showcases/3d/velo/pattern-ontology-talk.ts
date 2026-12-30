import { construction, group, label, slab, strokes } from '#lib/holograms/hologram-parts.ts';
import {
	dashedRing,
	overdrawnFrame,
	registrationMark,
	sketchedArrow,
	sketchedUnderline,
} from '#lib/holograms/hologram-paths.ts';
import {
	type BeatPlan,
	type Gesture,
	type Hologram,
	type HologramPoint,
	type HologramTalk,
	type Shot,
	talkOf,
} from '#lib/holograms/hologram-talk.ts';
import { storePointer, takePointer } from '#lib/holograms/velo-acts.ts';
import type { Composition } from './adaptive-feature-supply-talk.ts';

export const ONTOLOGY_BEATS = ['question', 'record', 'parts', 'whole', 'relations', 'follow', 'clear'] as const;
export type OntologyBeat = (typeof ONTOLOGY_BEATS)[number];

const RECORD_PARTS = ['rules', 'code', 'proof'] as const;
type RecordPart = (typeof RECORD_PARTS)[number];

const NEIGHBOURS = ['design', 'quarantine'] as const;
type Neighbour = (typeof NEIGHBOURS)[number];

export interface OntologyTalkWords {
	title: string;
	record: string;
	parts: Record<RecordPart, string>;
	neighbours: Record<Neighbour, string>;
	links: Record<Neighbour, string>;
	remark: string;
	captions: Record<OntologyBeat, string>;
}

interface Arrangement {
	title: HologramPoint;
	titleWidth: number;
	record: HologramPoint;
	neighbours: Record<Neighbour, HologramPoint>;
	links: Record<Neighbour, { from: HologramPoint; to: HologramPoint; rise: number; label: HologramPoint }>;
	ring: HologramPoint;
	remark: HologramPoint;
}

const ARRANGEMENTS: Record<Composition, Arrangement> = {
	wide: {
		title: [0.33, 1.7, -0.16],
		titleWidth: 1.1,
		record: [0.02, 1.08, -0.05],
		neighbours: { design: [0.72, 1.32, -0.12], quarantine: [0.72, 0.86, -0.12] },
		links: {
			design: { from: [0.25, 1.17, 0.02], to: [0.5, 1.31, 0], rise: 0.04, label: [0.35, 1.36, 0] },
			quarantine: { from: [0.25, 1.0, 0.02], to: [0.48, 0.9, 0.02], rise: -0.04, label: [0.35, 0.83, 0] },
		},
		ring: [0.02, 1.08, -0.2],
		remark: [0.2, 0.69, 0],
	},
	tall: {
		title: [0, 2.17, -0.16],
		titleWidth: 0.98,
		record: [0.32, 0.78, -0.05],
		neighbours: { design: [0.3, 1.86, -0.12], quarantine: [0.3, 1.42, -0.12] },
		links: {
			design: { from: [0.54, 1.03, 0.02], to: [0.54, 1.75, 0], rise: 0, label: [0.42, 1.65, 0] },
			quarantine: { from: [0.17, 1.05, 0.02], to: [0.17, 1.31, 0], rise: 0, label: [0.32, 1.18, 0] },
		},
		ring: [0.32, 0.78, -0.2],
		remark: [0.24, 0.32, 0.02],
	},
};

const ONE_TAKE: Record<Composition, Shot> = {
	wide: {
		at: 0,
		camera: { eye: [-0.06, 1.17, 3.06], look: [-0.06, 1.17, 0], lens: 24 },
		figure: { at: [-0.71, 0, 0.06], turn: 0.95 },
	},
	tall: {
		at: 0,
		camera: { eye: [0, 1.28, 4.9], look: [0, 1.28, 0], lens: 24 },
		figure: { at: [-0.34, 0, 0.04], turn: 0.8 },
	},
};

const RECORD = 'record';
const LAYER: HologramPoint = [0.4, 0.105, 0.2];
const PITCH = 0.115;
const APART = 0.175;
const SHOWN_TURN = 0.5;
const CARD: HologramPoint = [0.4, 0.17, 0.06];
const SIGNAL = 'signal';

const layerId = (part: RecordPart) => `${RECORD}.${part}`;
const layerPlace = (index: number, pitch: number, slide = 0): HologramPoint => [slide, (1 - index) * pitch, 0];

function holograms(words: OntologyTalkWords, plan: Arrangement): Hologram[] {
	return [
		construction(
			'title.frame',
			[
				...overdrawnFrame(plan.titleWidth + 0.08, 0.17, 0.04),
				...registrationMark([-plan.titleWidth / 2 - 0.04, 0.085, 0], 0.014),
				...registrationMark([plan.titleWidth / 2 + 0.04, 0.085, 0], 0.014),
			],
			undefined,
			plan.title,
		),
		label('title', undefined, plan.title, words.title, { height: 0.088, maxWidth: plan.titleWidth, look: 'title' }),
		construction('ring', dashedRing(0.31), undefined, plan.ring),
		group(RECORD, plan.record, 0),
		label(`${RECORD}.name`, RECORD, [0, PITCH * 1.5 + 0.045, LAYER[2] / 2], words.record, {
			height: 0.046,
			maxWidth: 0.5,
		}),
		...RECORD_PARTS.flatMap((part, i): Hologram[] => [
			slab(layerId(part), RECORD, layerPlace(i, PITCH), LAYER, 0.014, true),
			label(`${layerId(part)}.name`, layerId(part), [0, 0, LAYER[2] / 2 + 0.003], words.parts[part], {
				height: 0.042,
				maxWidth: LAYER[0] * 0.86,
			}),
		]),
		construction(
			'axis',
			[
				{
					path: [
						[0, 0.3, 0],
						[0, -0.3, 0],
					],
					dashed: true,
				},
				...registrationMark([0, 0.3, 0], 0.012),
				...registrationMark([0, -0.3, 0], 0.012),
			],
			undefined,
			plan.record,
		),
		...NEIGHBOURS.flatMap((id): Hologram[] => {
			const { from, to, rise, label: at } = plan.links[id];
			return [
				group(id, plan.neighbours[id], -0.2),
				slab(`${id}.body`, id, [0, 0, 0], CARD, 0.018, true),
				label(`${id}.name`, id, [0, 0, CARD[2] / 2 + 0.004], words.neighbours[id], {
					height: 0.036,
					maxWidth: CARD[0] * 0.88,
				}),
				strokes(`${id}.link`, sketchedArrow(from, to, rise, 0.045, 3)),
				label(`${id}.link.name`, undefined, at, words.links[id], { height: 0.032, maxWidth: 0.3, look: 'remark' }),
			];
		}),
		{
			id: SIGNAL,
			at: plan.links.design.from,
			tone: 'light',
			shape: { kind: 'slab', size: [0.03, 0.03, 0.03], radius: 0.006 },
		},
		label('remark', undefined, plan.remark, words.remark, { height: 0.046, maxWidth: 0.9, look: 'remark' }),
		strokes('remark.line', sketchedUnderline(0.42, 4), [plan.remark[0], plan.remark[1] - 0.045, plan.remark[2]]),
	];
}

const quiet = (target: string, at: number, seconds: number): Gesture => ({
	do: 'draw',
	target,
	byHand: false,
	at,
	for: seconds,
});

function beatPlans(words: OntologyTalkWords, plan: Arrangement): BeatPlan[] {
	const { design, quarantine } = plan.links;
	const [taken, stored] = [takePointer(0.4), storePointer(2.85)];
	const beats: Record<OntologyBeat, Omit<BeatPlan, 'id' | 'caption'>> = {
		question: {
			seconds: 3.6,
			acts: [{ clip: 'idle', at: 0 }, ...taken.acts],
			gestures: [
				{ do: 'fade', targets: [SIGNAL], to: 0, at: 0, for: 0.001 },
				...taken.gestures,
				quiet('title.frame', 1.6, 1.6),
				quiet('title', 2.1, 1.1),
			],
		},
		record: {
			seconds: 5.6,
			gestures: [
				quiet('ring', 0, 1.6),
				...RECORD_PARTS.map(
					(part, i): Gesture => ({ do: 'draw', target: layerId(part), at: 0.6 + i * 1.15, for: 1.4 }),
				),
				quiet(`${RECORD}.name`, 4, 0.8),
			],
		},
		parts: {
			seconds: 6.4,
			gestures: [
				quiet('axis', 0.2, 1),
				{ do: 'touch', target: RECORD, offset: [LAYER[0] / 2, 0, LAYER[2] / 2], at: 0.7, for: 1.6 },
				{ do: 'turn', target: RECORD, to: SHOWN_TURN, at: 0.8, for: 1.5 },
				{ do: 'fade', targets: [`${RECORD}.name`], to: 0, at: 0.8, for: 0.5 },
				...RECORD_PARTS.map(
					(part, i): Gesture => ({
						do: 'move',
						target: layerId(part),
						to: layerPlace(i, APART, (i - 1) * -0.03),
						at: 1.4,
						for: 1.3,
					}),
				),
				...RECORD_PARTS.flatMap((part, i): Gesture[] => [
					quiet(`${layerId(part)}.name`, 2.4 + i * 0.9, 0.6),
					{ do: 'glow', targets: [layerId(part)], level: 1, at: 2.4 + i * 0.9, for: 0.3 },
					{ do: 'glow', targets: [layerId(part)], level: 0.2, at: 3.4 + i * 0.9, for: 0.5 },
					{ do: 'touch', target: layerId(part), offset: [-LAYER[0] / 2, 0, LAYER[2] / 2], at: 2.6 + i * 0.9, for: 0.3 },
				]),
			],
		},
		whole: {
			seconds: 3.4,
			gestures: [
				{ do: 'touch', target: layerId('rules'), offset: [0, LAYER[1] / 2, LAYER[2] / 2], at: 0.4, for: 1.3 },
				...RECORD_PARTS.map(
					(part, i): Gesture => ({ do: 'move', target: layerId(part), to: layerPlace(i, PITCH), at: 0.5, for: 1.2 }),
				),
				{ do: 'turn', target: RECORD, to: 0.2, at: 0.8, for: 1.4 },
				{ do: 'erase', targets: ['axis'], at: 0.8, for: 0.8 },
				{ do: 'fade', targets: [`${RECORD}.name`], to: 1, at: 1.6, for: 0.6 },
				{ do: 'fade', targets: ['ring'], to: 0.3, at: 1, for: 1 },
			],
		},
		relations: {
			seconds: 7,
			gestures: [
				...NEIGHBOURS.flatMap((id, i): Gesture[] => [
					quiet(`${id}.body`, 0.2 + i * 0.5, 1.4),
					quiet(`${id}.name`, 1.1 + i * 0.5, 0.7),
					{ do: 'draw', target: `${id}.link`, at: 2 + i * 2, for: 1.4 },
					quiet(`${id}.link.name`, 2.9 + i * 2, 0.7),
				]),
			],
		},
		follow: {
			seconds: 6.4,
			gestures: [
				{ do: 'fade', targets: [SIGNAL], to: 1, at: 0.4, for: 0.3 },
				{ do: 'glow', targets: [SIGNAL], level: 1, at: 0.4, for: 0.3 },
				{ do: 'move', target: SIGNAL, to: design.to, arc: design.rise, at: 0.8, for: 1.3 },
				{ do: 'glow', targets: ['design.body'], level: 1, at: 1.9, for: 0.5 },
				{ do: 'move', target: SIGNAL, to: design.from, arc: design.rise, at: 2.3, for: 0.8 },
				{ do: 'move', target: SIGNAL, to: quarantine.from, at: 3.1, for: 0.3 },
				{ do: 'move', target: SIGNAL, to: quarantine.to, arc: quarantine.rise, at: 3.4, for: 1.1 },
				{ do: 'glow', targets: ['quarantine.body'], level: 1, at: 4.4, for: 0.5 },
				{ do: 'fade', targets: [SIGNAL], to: 0, at: 4.7, for: 0.4 },
				{ do: 'glow', targets: ['design.body', 'quarantine.body'], level: 0.3, at: 5.2, for: 0.8 },
				quiet('remark', 1, 1.2),
				{ do: 'draw', target: 'remark.line', at: 3.2, for: 1.4 },
			],
		},
		clear: {
			seconds: 5.6,
			acts: stored.acts,
			gestures: [
				{
					do: 'erase',
					targets: [
						...NEIGHBOURS,
						...NEIGHBOURS.flatMap((id) => [`${id}.link`, `${id}.link.name`]),
						'remark',
						'remark.line',
					],
					at: 0.8,
					for: 1.2,
				},
				{ do: 'sweep', from: quarantine.to, to: plan.record, at: 0.7, for: 1.4 },
				{ do: 'erase', targets: [RECORD, 'ring'], at: 1.6, for: 1.2 },
				{ do: 'erase', targets: ['title', 'title.frame'], at: 1.9, for: 1.2 },
				...stored.gestures,
			],
		},
	};
	return ONTOLOGY_BEATS.map((id) => ({ id, caption: words.captions[id], ...beats[id] }));
}

export function patternOntologyTalk(words: OntologyTalkWords, composition: Composition): HologramTalk {
	const plan = ARRANGEMENTS[composition];
	const [first, ...others] = beatPlans(words, plan);
	return talkOf('pattern-ontology', words.title, holograms(words, plan), [
		{ ...first, shots: [ONE_TAKE[composition]] },
		...others,
	]);
}
