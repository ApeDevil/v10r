import { describe, expect, it } from 'vitest';
import { box, feature, glyphLibrary, indicator } from '#lib/glyphs/glyph-definition.ts';
import { poseOf } from '#lib/glyphs/glyph-pose.ts';
import { ENCLOSURE_SHARE, explainerPose, focusOf, movingOf, OUT_OF_FOCUS_SHARE } from './explainer-pose.ts';
import { explainerProblems, type TechnologyExplainer } from './technology-explainer.ts';

const library = glyphLibrary([
	{
		id: 'machine',
		level: 'G4',
		intent: 'A housing with a pump and a valve inside, and a pipe outside.',
		features: [
			feature('housing', 'housing', [box('shell', [0.6, 0.6, 0.6], [0, 0, 0], 'casing')]),
			feature('pump', 'pump', [{ ...box('body', [0.1, 0.1, 0.1], [-0.1, 0, 0], 'trim'), inside: 'housing' }], {
				motion: { kind: 'pulse', depth: 0.5, period: 2 },
			}),
			feature('valve', 'valve', [{ ...box('body', [0.1, 0.1, 0.1], [0.1, 0, 0], 'trim'), inside: 'housing' }]),
			indicator('stream', 'stream', [{ ...box('mark', [0.02, 0.02, 0.02], [0, 0.2, 0], 'trim'), inside: 'housing' }], {
				motion: { kind: 'flow', along: ['+x'], travel: 0.05, period: 2 },
			}),
			feature('pipe', 'pipe', [box('run', [0.1, 0.05, 0.05], [0.35, 0, 0], 'heating-flow')]),
			// The pump's section: its back half and what a cut shows, authored inside the pump.
			feature('pump-section', 'pump, cut through', [
				{ ...box('back', [0.1, 0.1, 0.05], [-0.1, 0, -0.025], 'trim'), inside: 'pump' },
				{ ...box('impeller', [0.04, 0.04, 0.04], [-0.1, 0, 0.025], 'casing'), inside: 'pump' },
			]),
		],
	},
]);
const pose = poseOf(library, 'machine');
const explainer: TechnologyExplainer = {
	subject: 'machine',
	title: 'Machine',
	summary: 'A machine.',
	picture: { glyph: 'machine', enclosure: ['housing'], sections: ['pump'] },
	elements: [
		{ id: 'pump', label: 'Pump', description: 'Pumps.', features: ['pump', 'pump-section'], apart: [0, 0.2, 0] },
		{ id: 'valve', label: 'Valve', description: 'Throttles.', features: ['valve'] },
		{ id: 'housing', label: 'Housing', description: 'Encloses.', features: ['housing'] },
	],
	steps: [
		{ id: 'pumping', title: 'Pumping', text: 'The pump runs.', elements: ['pump'], moving: ['pump'] },
		{ id: 'throttling', title: 'Throttling', text: 'The valve narrows.', elements: ['valve'], moving: ['stream'] },
	],
	sequenceTitle: 'Operation',
	sections: [{ heading: 'Principle', paragraphs: ['It works.'], basis: 'principle' }],
	references: [{ title: 'A reference', publisher: 'A publisher', url: 'https://example.test/' }],
};
const presenceOf = (shownPose: typeof pose, key: string) =>
	shownPose.solids.find((solid) => solid.key === key)?.presence ?? 1;
const still = { elapsed: 0 };

describe('explainerPose', () => {
	it('closed, draws nothing of what the enclosure holds', () => {
		const closed = explainerPose(explainer, pose, { mode: 'assembled', ...still });
		expect(presenceOf(closed, 'housing/shell')).toBe(1);
		expect(presenceOf(closed, 'pump/body')).toBe(0);
		expect(presenceOf(closed, 'stream/mark')).toBe(0);
		expect(presenceOf(closed, 'pipe/run')).toBe(1);
	});

	it('shows an authored section only in the sectioned mode, and in place of what it cuts through', () => {
		for (const mode of ['assembled', 'revealed', 'exploded'] as const) {
			const shown = explainerPose(explainer, pose, { mode, ...still });
			expect(presenceOf(shown, 'pump-section/impeller'), mode).toBe(0);
			expect(presenceOf(shown, 'pump-section/back'), mode).toBe(0);
		}
		const cut = explainerPose(explainer, pose, { mode: 'sectioned', ...still });
		expect(presenceOf(cut, 'pump/body')).toBe(0);
		expect(presenceOf(cut, 'pump-section/impeller')).toBe(1);
		expect(presenceOf(cut, 'pump-section/back')).toBe(1);
		expect(presenceOf(cut, 'housing/shell')).toBe(ENCLOSURE_SHARE);
		expect(presenceOf(cut, 'valve/body')).toBe(1);
	});

	it('revealed, makes the enclosure see-through and leaves the workings whole', () => {
		const open = explainerPose(explainer, pose, { mode: 'revealed', ...still });
		expect(presenceOf(open, 'housing/shell')).toBe(ENCLOSURE_SHARE);
		expect(presenceOf(open, 'pump/body')).toBe(1);
	});

	it('holds back whatever is not in focus, for a step and for a picked element', () => {
		const atStep = explainerPose(explainer, pose, { mode: 'revealed', step: 'throttling', ...still });
		expect(presenceOf(atStep, 'valve/body')).toBe(1);
		expect(presenceOf(atStep, 'stream/mark')).toBe(1);
		expect(presenceOf(atStep, 'pump/body')).toBe(OUT_OF_FOCUS_SHARE);
		const picked = explainerPose(explainer, pose, { mode: 'revealed', step: 'throttling', element: 'pump', ...still });
		expect(presenceOf(picked, 'pump/body')).toBe(1);
		expect(presenceOf(picked, 'valve/body')).toBe(OUT_OF_FOCUS_SHARE);
	});

	it('shows a picked enclosure closed, as the thing it is', () => {
		const picked = explainerPose(explainer, pose, { mode: 'revealed', element: 'housing', ...still });
		expect(presenceOf(picked, 'housing/shell')).toBe(1);
	});

	it('moves apart only elements that say where to, by the spread', () => {
		const at = (shownPose: typeof pose, key: string) => shownPose.solids.find((solid) => solid.key === key)?.at;
		const apart = explainerPose(explainer, pose, { mode: 'exploded', ...still });
		expect(at(apart, 'pump/body')).toEqual([-0.1, 0.2, 0]);
		expect(at(apart, 'valve/body')).toEqual([0.1, 0, 0]);
		const half = explainerPose(explainer, pose, { mode: 'exploded', spread: 0.5, ...still });
		expect(at(half, 'pump/body')).toEqual([-0.1, 0.1, 0]);
	});

	it('is the still picture at zero seconds and moves only what the step moves', () => {
		expect(explainerPose(explainer, pose, { mode: 'revealed', elapsed: 0 }).solids[1]).toBe(pose.solids[1]);
		const pumping = explainerPose(explainer, pose, { mode: 'revealed', step: 'pumping', elapsed: 1 });
		expect(presenceOf(pumping, 'pump/body')).toBeCloseTo(0.5);
		const throttling = explainerPose(explainer, pose, { mode: 'revealed', step: 'throttling', elapsed: 1 });
		expect(presenceOf(throttling, 'pump/body')).toBe(OUT_OF_FOCUS_SHARE);
		expect(movingOf(explainer, pose)).toEqual(new Set(['pump', 'stream']));
	});

	it('is deterministic: the same view gives the same pose', () => {
		const shown = { mode: 'exploded' as const, step: 'pumping', elapsed: 3.3, spread: 0.4 };
		expect(explainerPose(explainer, pose, shown)).toEqual(explainerPose(explainer, pose, shown));
	});

	it('has everything in focus when nothing is picked', () => {
		expect(focusOf(explainer, {}).size).toBe(0);
	});
});

describe('explainerProblems', () => {
	it('finds nothing in a sound explainer', () => {
		expect(explainerProblems(explainer, library)).toEqual([]);
	});

	it('names what does not hold', () => {
		const broken: TechnologyExplainer = {
			...explainer,
			picture: { glyph: 'machine', enclosure: ['lid'] },
			elements: [
				...explainer.elements,
				{ id: 'pump', label: 'Pump again', description: '', features: ['pump', 'rotor'] },
				{ id: 'Bad Id', label: 'Bad', description: '', features: [] },
			],
			steps: [{ id: 'pumping', title: '', text: '', elements: ['motor'], moving: ['valve'] }],
			sequenceTitle: undefined,
			references: [],
		};
		const problems = explainerProblems(broken, library).join('\n');
		for (const expected of [
			'enclosure names feature "lid"',
			'element "pump" is stated twice',
			'feature "pump" belongs to two elements',
			'names feature "rotor"',
			'id "Bad Id" is not kebab-case',
			'element "Bad Id" is drawn by no feature',
			'names element "motor"',
			'moves feature "valve", which has no motion',
			'does not say which operation it shows',
			'states a principle without a reference',
		])
			expect(problems).toContain(expected);
	});

	it('says so when the picture does not exist', () => {
		expect(explainerProblems({ ...explainer, picture: { glyph: 'nothing' } }, library)).toEqual([
			'picture glyph "nothing" is not defined',
		]);
	});
});
