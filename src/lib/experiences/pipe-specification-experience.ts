/**
 * E2 — Interactive form: a pipe specification for one heating circuit. Structured inputs (a
 * choice, a size, a length, a switch, a short label), validation per field and across fields,
 * an editable state, a submit step and a deterministic result — and no personal data: the only
 * free text is a circuit label, restricted to a short pattern, and nothing is sent or stored.
 *
 * The rules and the result are illustrative, not an engineering standard; they exist so the
 * form has something real to validate and compute.
 */
import type { ExperienceIssue } from './experience-contract.ts';
import { type ParameterState, parameterExperience } from './parameter-experience.ts';

/** Inner diameters assumed per nominal size (mm), for the water content. Illustrative. */
const INNER_DIAMETER_MM: Readonly<Record<string, number>> = {
	'15': 16,
	'20': 21.6,
	'25': 27.2,
	'32': 35.9,
	'40': 41.8,
};
const MEDIUM_CODE: Readonly<Record<string, string>> = { 'heating-water': 'HW', brine: 'BR', 'hot-water': 'DHW' };

export interface PipeSpecificationResult {
	/** The specification code, e.g. `HW-DN25-12.5-I`. */
	code: string;
	label: string;
	/** Litres of medium the pipe holds. */
	contentLitres: number;
}

export const PIPE_SPECIFICATION_EXPERIENCE = parameterExperience<PipeSpecificationResult>({
	id: 'pipe-specification',
	title: 'Pipe specification (interactive form)',
	summary:
		'A small form that specifies one pipe of a heating circuit — medium, nominal size, length, insulation and a circuit label — validates it and, once submitted, gives a specification code and the water content. No personal data; nothing is sent or stored.',
	version: 1,
	path: '/showcases/experiences/pipe-specification',
	submittable: true,
	fields: [
		{
			kind: 'choice',
			name: 'medium',
			label: 'Medium',
			description: 'What flows in the pipe.',
			options: [
				{ value: 'heating-water', label: 'Heating water' },
				{ value: 'brine', label: 'Brine' },
				{ value: 'hot-water', label: 'Domestic hot water' },
			],
			initial: 'heating-water',
		},
		{
			kind: 'choice',
			name: 'nominal',
			label: 'Nominal size',
			description: 'Nominal diameter (DN).',
			options: Object.keys(INNER_DIAMETER_MM).map((size) => ({ value: size, label: `DN ${size}` })),
			initial: '25',
		},
		{
			kind: 'number',
			name: 'length',
			label: 'Length',
			description: 'Length of the pipe run.',
			min: 0.5,
			max: 100,
			step: 0.5,
			unit: 'm',
			initial: 10,
		},
		{
			kind: 'switch',
			name: 'insulated',
			label: 'Insulated',
			description: 'Whether the pipe is insulated.',
			initial: true,
		},
		{
			kind: 'text',
			name: 'circuit',
			label: 'Circuit label',
			description: 'A short label for the circuit, e.g. "Floor 1 supply". Not a name or any personal detail.',
			maxLength: 32,
			pattern: "[A-Za-z0-9][A-Za-z0-9 ._'-]*",
			patternHint: "letters, digits, spaces and . _ ' - only, starting with a letter or digit.",
			initial: 'Circuit 1',
		},
	],
	rules(state: ParameterState): ExperienceIssue[] {
		const issues: ExperienceIssue[] = [];
		if (state.nominal === '15' && Number(state.length) > 50) {
			issues.push({
				field: 'length',
				message: 'This form allows DN 15 runs up to 50 m; choose a larger size or a shorter run.',
			});
		}
		if (state.medium === 'hot-water' && state.insulated !== true) {
			issues.push({ field: 'insulated', message: 'Domestic hot water pipes must be insulated in this specification.' });
		}
		return issues;
	},
	result(state) {
		const inner = INNER_DIAMETER_MM[String(state.nominal)] ?? 0;
		const length = Number(state.length);
		const contentLitres = Math.round(Math.PI * (inner / 200) ** 2 * length * 10 * 100) / 100;
		return {
			code: `${MEDIUM_CODE[String(state.medium)] ?? '?'}-DN${state.nominal}-${length}-${state.insulated ? 'I' : 'U'}`,
			label: String(state.circuit),
			contentLitres,
		};
	},
	describeResult: (result) => [
		`Specification **${result.code}** for "${result.label}".`,
		`The run holds about ${result.contentLitres} l.`,
	],
	caveat: 'Illustrative rules and inner diameters, not an engineering standard.',
});
