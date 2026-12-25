import { describe, expect, it } from 'vitest';
import protocol from '../application-delivery/protocol.json';
import { summarize } from '../application-delivery/statistics.mjs';
import applications from './applications.json';
import recorded from './operator/runs.json';
import { correctedField } from './repeats.json';

const NOTHING_SHOWN = { counted: 18, void: 0, verdicts: { cards: 'nothing shown', mcp: 'nothing shown' } };

describe('counted runs of the asset workspace', () => {
	it('holds every run that the protocol asks for, each with its first attempt', () => {
		const { repeats } = protocol.apps['asset-workspace'];
		const perArm = Object.groupBy(recorded.runs, ({ arm }) => arm);
		expect(Object.keys(perArm).sort()).toEqual(Object.keys(protocol.arms).sort());
		for (const runs of Object.values(perArm)) expect(runs).toHaveLength(repeats);
		expect(Object.keys(applications).sort()).toEqual(recorded.runs.map(({ run }) => run).sort());
		expect(new Set(recorded.runs.map(({ model }) => model))).toEqual(new Set([protocol.model]));
	});

	it('leads to the verdicts that the report states', () => {
		expect(summarize(recorded.runs)).toMatchObject(NOTHING_SHOWN);
	});

	it('leads to the same verdicts when a label may enclose its field', () => {
		const shares = new Map(Object.entries(correctedField).map(([run, { share }]) => [run, share]));
		expect(summarize(recorded.runs.map((run) => ({ ...run, share: shares.get(run.run) })))).toMatchObject(
			NOTHING_SHOWN,
		);
	});
});
