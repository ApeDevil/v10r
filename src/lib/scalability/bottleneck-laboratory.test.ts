import { describe, expect, it } from 'vitest';
import prices from '#lib/ced/prices.json' with { type: 'json' };
import type { PriceList } from '#lib/ced/workload-cost.ts';
import { defaultSetting, type LaboratorySetting, readSetting, settingVariant } from './bottleneck-laboratory.ts';

const list = prices as PriceList;
const at = (change: Partial<LaboratorySetting>) => readSetting({ ...defaultSetting(), ...change }, list);

describe('the bottleneck laboratory', () => {
	it('starts on current Velociraptor with the levers untouched, and names what binds first', () => {
		const reading = at({});
		expect(settingVariant(reading.setting)).toEqual({});
		expect(reading.evaluation?.current).toBe(true);
		expect(reading.evaluation?.capacity.bottleneck?.resource).toBe('neon-free-compute');
	});

	it('leaves a profile with hosts as modelled until the reader changes them', () => {
		const modelled = { architecture: 'independently-scaled', hosts: 3, cores: 1 } as const;
		expect(settingVariant({ ...defaultSetting(), ...modelled })).toEqual({});
		expect(settingVariant({ ...defaultSetting(), ...modelled, hosts: 6 })).toEqual({ hostsPerRegion: 6 });
	});

	it('overload refuses or degrades demand instead of serving it, and removing work moves the limit away', () => {
		const calm = at({ example: 'quiet-site' });
		const overloaded = at({ example: 'launch-spike', growth: 100 });
		const served = (reading: ReturnType<typeof at>) => {
			const outcomes = reading.evaluation?.resilience.outcomes ?? [];
			return outcomes.reduce((sum, o) => sum + o.served.value, 0) / outcomes.reduce((sum, o) => sum + o.offered, 0);
		};
		expect(served(overloaded)).toBeLessThan(served(calm));
		const rows = Object.fromEntries(at({ growth: 10 }).mitigations.map((row) => [row.id, row]));
		const headroom = (id: string) => {
			const row = rows[id];
			return 'summary' in row ? (row.summary.bottleneck?.headroomFactor.value ?? Number.POSITIVE_INFINITY) : null;
		};
		expect(headroom('remove-work')).toBeGreaterThan(headroom('configured') as number);
		expect(rows['horizontal-scaling']).toEqual({ id: 'horizontal-scaling', unavailable: 'no-hosts' });
	});

	it('scales a profile with hosts up and out, and compares the same mix on all six profiles', () => {
		const reading = at({ architecture: 'independently-scaled', hosts: 3, example: 'launch-spike', growth: 30 });
		const ids = reading.mitigations.filter((row) => 'summary' in row).map((row) => row.id);
		expect(ids).toEqual(
			expect.arrayContaining(['configured', 'remove-work', 'vertical-scaling', 'horizontal-scaling']),
		);
		expect(reading.alternatives.map((row) => row.id)).toHaveLength(6);
	});

	it('refuses an out-of-range setting by name instead of clamping it', () => {
		const reading = at({ peakToAverage: 0.5 });
		expect(reading.evaluation).toBeNull();
		expect(reading.problems.map((problem) => problem.field)).toContain('peakToAverage');
		expect(at({ requestsFactor: Number.NaN }).problems[0]?.code).toBe('not-finite');
	});
});
