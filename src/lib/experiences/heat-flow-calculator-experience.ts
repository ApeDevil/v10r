/**
 * E3 — Interactive calculator: the water flow a heating output needs, and the idealised
 * efficiency of a heat pump lifting heat between two temperatures. Deterministic and local: the
 * result is a pure function of five parameters, computed wherever the state is (the page, the
 * MCP server, the View, an agent's site tool call) with the same numbers.
 *
 * Volume flow V̇ = Q / (c · ΔT) with water's c = 4.186 kJ/(kg·K) and 1 kg/l. Carnot COP
 * = T_flow / (T_flow − T_source) in kelvin; the estimate scales it by a quality factor. These are
 * textbook relations, not a product's rating.
 */
import type { ExperienceIssue } from './experience-contract.ts';
import { type ParameterState, parameterExperience } from './parameter-experience.ts';

const WATER_HEAT_CAPACITY = 4.186; // kJ/(kg·K)
const KELVIN = 273.15;
/** The least lift the formula is read for; below it the Carnot figure grows without bound. */
export const MIN_LIFT_K = 10;

export interface HeatFlowResult {
	/** l/h of water for the output at the spread. */
	volumeFlowLitresPerHour: number;
	carnotCop: number;
	estimatedCop: number;
	/** kW of electricity the estimate implies. */
	electricInputKw: number;
}

const round = (value: number, digits: number) => Math.round(value * 10 ** digits) / 10 ** digits;

export function heatFlow(state: ParameterState): HeatFlowResult {
	const output = Number(state.output);
	const flow = Number(state.flow);
	const carnot = (flow + KELVIN) / (flow - Number(state.source));
	const estimated = carnot * Number(state.quality);
	return {
		volumeFlowLitresPerHour: round((output * 3600) / (WATER_HEAT_CAPACITY * Number(state.spread)), 1),
		carnotCop: round(carnot, 2),
		estimatedCop: round(estimated, 2),
		electricInputKw: round(output / estimated, 2),
	};
}

export const HEAT_FLOW_CALCULATOR_EXPERIENCE = parameterExperience<HeatFlowResult>({
	id: 'heat-flow-calculator',
	title: 'Heat flow calculator (interactive calculator)',
	summary:
		'An engineering calculator: the water flow a heating output needs at a temperature spread, and the idealised (Carnot) and estimated efficiency of a heat pump between a source and a flow temperature.',
	version: 1,
	path: '/showcases/experiences/heat-flow-calculator',
	fields: [
		{
			kind: 'number',
			name: 'output',
			label: 'Heating output',
			description: 'Heat delivered.',
			min: 0.5,
			max: 200,
			step: 0.1,
			unit: 'kW',
			initial: 8,
		},
		{
			kind: 'number',
			name: 'spread',
			label: 'Temperature spread',
			description: 'Flow minus return temperature.',
			min: 2,
			max: 20,
			step: 0.5,
			unit: 'K',
			initial: 5,
		},
		{
			kind: 'number',
			name: 'flow',
			label: 'Flow temperature',
			description: 'Temperature the heat is delivered at.',
			min: 25,
			max: 75,
			step: 1,
			unit: '°C',
			initial: 35,
		},
		{
			kind: 'number',
			name: 'source',
			label: 'Source temperature',
			description: 'Temperature of the heat source (air, brine, water).',
			min: -25,
			max: 25,
			step: 1,
			unit: '°C',
			initial: 2,
		},
		{
			kind: 'number',
			name: 'quality',
			label: 'Quality factor',
			description: 'Share of the Carnot efficiency a real machine reaches.',
			min: 0.3,
			max: 0.7,
			step: 0.05,
			initial: 0.5,
		},
	],
	rules(state: ParameterState): ExperienceIssue[] {
		return Number(state.flow) - Number(state.source) < MIN_LIFT_K
			? [
					{
						field: 'flow',
						message: `The flow temperature must be at least ${MIN_LIFT_K} K above the source temperature.`,
					},
				]
			: [];
	},
	result: heatFlow,
	describeResult: (result) => [
		`Water flow: **${result.volumeFlowLitresPerHour} l/h**.`,
		`Carnot COP ${result.carnotCop}; estimated COP **${result.estimatedCop}**, about ${result.electricInputKw} kW electric input.`,
	],
	caveat: 'Textbook relations for orientation, not a product rating or a design calculation.',
});
