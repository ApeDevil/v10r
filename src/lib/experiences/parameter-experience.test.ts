import { describe, expect, it } from 'vitest';
import { GLYPH_TURNTABLE_EXPERIENCE } from './glyph-turntable-experience.ts';
import { HEAT_FLOW_CALCULATOR_EXPERIENCE, heatFlow } from './heat-flow-calculator-experience.ts';
import { LIT_CUBE_EXPERIENCE } from './lit-cube-experience.ts';
import { checkField, displayValue, MAX_PARAM_LENGTH, type ParameterExperience } from './parameter-experience.ts';
import { PIPE_SPECIFICATION_EXPERIENCE } from './pipe-specification-experience.ts';
import { STATIC_IMAGE_EXPERIENCE } from './static-image-experience.ts';

const action = (contract: { actions: readonly { name: string }[] }, name: string) =>
	contract.actions.find((entry) => entry.name === name) as unknown as {
		apply: (
			state: never,
			input: Record<string, unknown>,
		) => { ok: boolean; state?: Record<string, unknown>; issues?: { field: string }[] };
	};
const PARAMETER_EXPERIENCES = [
	STATIC_IMAGE_EXPERIENCE,
	PIPE_SPECIFICATION_EXPERIENCE,
	HEAT_FLOW_CALCULATOR_EXPERIENCE,
	GLYPH_TURNTABLE_EXPERIENCE,
	LIT_CUBE_EXPERIENCE,
] as unknown as readonly ParameterExperience<unknown>[];

describe('a parameter experience derives its contract from its fields', () => {
	it('every initial state is valid, parses to itself and has a description', () => {
		for (const contract of PARAMETER_EXPERIENCES) {
			expect(contract.parseState(contract.initialState), contract.id).toEqual(contract.initialState);
			expect(contract.issuesOf(contract.initialState), contract.id).toEqual([]);
			expect(contract.describe(contract.snapshot(contract.initialState)), contract.id).toContain(contract.title);
		}
	});

	it('the state schema names every field with its bounds and refuses extra properties', () => {
		const schema = HEAT_FLOW_CALCULATOR_EXPERIENCE.stateSchema as {
			properties: Record<string, { minimum?: number; maximum?: number }>;
			additionalProperties: boolean;
		};
		expect(Object.keys(schema.properties)).toEqual(['output', 'spread', 'flow', 'source', 'quality']);
		expect(schema.properties.output).toMatchObject({ minimum: 0.5, maximum: 200 });
		expect(schema.additionalProperties).toBe(false);
	});

	it('a picture with nothing to change offers only view', () => {
		expect(STATIC_IMAGE_EXPERIENCE.actions.map((entry) => entry.name)).toEqual(['view']);
	});

	it('set validates every value and changes nothing when any is refused', () => {
		const set = action(HEAT_FLOW_CALCULATOR_EXPERIENCE, 'set');
		const initial = HEAT_FLOW_CALCULATOR_EXPERIENCE.initialState as never;
		expect(set.apply(initial, { output: 12, spread: 'wide' })).toMatchObject({
			ok: false,
			issues: [{ field: 'spread' }],
		});
		expect(set.apply(initial, { colour: 'red' })).toMatchObject({ ok: false, issues: [{ field: 'colour' }] });
		expect(set.apply(initial, {})).toMatchObject({ ok: false });
		expect(set.apply(initial, { output: '12.5' })).toMatchObject({ ok: true, state: { output: 12.5 } });
	});

	it('rules across fields refuse a state a single field would allow', () => {
		const set = action(HEAT_FLOW_CALCULATOR_EXPERIENCE, 'set');
		const outcome = set.apply(HEAT_FLOW_CALCULATOR_EXPERIENCE.initialState as never, { source: 25, flow: 30 });
		expect(outcome).toMatchObject({ ok: false, issues: [{ field: 'flow' }] });
	});

	it('a form shows no result until submitted, and an edit reopens it', () => {
		const contract = PIPE_SPECIFICATION_EXPERIENCE;
		expect(contract.snapshot(contract.initialState).result).toBeUndefined();
		const submitted = action(contract, 'submit').apply(contract.initialState as never, {});
		expect(submitted.ok).toBe(true);
		expect(contract.snapshot(submitted.state as never).result).toMatchObject({
			code: expect.stringMatching(/^HW-DN25/),
		});
		const edited = action(contract, 'set').apply(submitted.state as never, { length: 12 });
		expect(edited.state?.submitted).toBe(false);
	});

	it('the form keeps free text to a short label: no markup, no long text', () => {
		const set = action(PIPE_SPECIFICATION_EXPERIENCE, 'set');
		const initial = PIPE_SPECIFICATION_EXPERIENCE.initialState as never;
		for (const circuit of ['<script>', 'a'.repeat(40), ' ', 'x\ny']) {
			expect(set.apply(initial, { circuit }).ok, circuit).toBe(false);
		}
		expect(set.apply(initial, { circuit: "Floor 1 supply-2's" }).ok).toBe(true);
		expect(set.apply(initial, { medium: 'hot-water', insulated: false })).toMatchObject({ ok: false });
	});

	it('readState names a submitted flag on an experience without one', () => {
		expect(HEAT_FLOW_CALCULATOR_EXPERIENCE.readState({ submitted: true }).state).toBeUndefined();
		expect(PIPE_SPECIFICATION_EXPERIENCE.readState({ submitted: 'yes' }).state).toBeUndefined();
		expect(PIPE_SPECIFICATION_EXPERIENCE.readState([]).state).toBeUndefined();
	});

	it('checkField and displayValue speak the units', () => {
		const field = HEAT_FLOW_CALCULATOR_EXPERIENCE.fields[0];
		expect(checkField(field, 'x'.repeat(MAX_PARAM_LENGTH + 1))).toMatchObject({ ok: false });
		expect(checkField(field, Number.NaN)).toMatchObject({ ok: false });
		expect(checkField(field, Infinity)).toMatchObject({ ok: false });
		expect(displayValue(field, 8)).toMatch(/8(\.0)? kW/);
		expect(displayValue(LIT_CUBE_EXPERIENCE.fields[0], 35)).toBe('35°');
	});
});

describe('the deterministic results', () => {
	it('the calculator follows the textbook formulas', () => {
		const result = heatFlow({
			...HEAT_FLOW_CALCULATOR_EXPERIENCE.initialState,
			output: 8,
			spread: 5,
			flow: 35,
			source: 2,
		});
		expect(result.volumeFlowLitresPerHour).toBeCloseTo((8 * 3600) / (4.186 * 5), 0);
		expect(result.carnotCop).toBeCloseTo((35 + 273.15) / 33, 1);
		expect(result.estimatedCop).toBeCloseTo(result.carnotCop * 0.5, 1);
	});

	it('the glyph turntable drops detail below the compact size', () => {
		const small = GLYPH_TURNTABLE_EXPERIENCE.snapshot({ ...GLYPH_TURNTABLE_EXPERIENCE.initialState, size: 48 });
		const large = GLYPH_TURNTABLE_EXPERIENCE.snapshot(GLYPH_TURNTABLE_EXPERIENCE.initialState);
		expect(small.result?.detail).toBe('compact');
		expect(large.result?.detail).toBe('full');
	});

	it('the lit cube reports its visible faces, brightest first', () => {
		const visible = LIT_CUBE_EXPERIENCE.snapshot(LIT_CUBE_EXPERIENCE.initialState).result?.visible ?? [];
		expect(visible.length).toBeGreaterThanOrEqual(2);
		expect(visible.length).toBeLessThanOrEqual(3);
		for (let index = 1; index < visible.length; index++)
			expect(visible[index - 1].light).toBeGreaterThanOrEqual(visible[index].light);
	});
});
