/**
 * A portable experience whose whole state is a handful of named parameters — a form, a
 * calculator, a configurable picture. Declaring the parameters once yields every part of the
 * experience contract that would otherwise be written per experience:
 *
 * | From the parameters        | Contract part                                                |
 * |----------------------------|--------------------------------------------------------------|
 * | types, ranges, options     | `stateSchema` (JSON Schema), `parseState`                    |
 * | the same checks            | the `set` action's validation, with one issue per field      |
 * | names and initial values   | `addressing` (query parameters; initial values are omitted)  |
 * | labels and units           | `snapshot().fields`, `describe()`                            |
 *
 * What stays per experience: rules across fields, the deterministic result, and any action that
 * is not "set some parameters". A form is a parameter experience with a submit step
 * (`submittable`): editing reopens it, submitting validates and shows the result. Nothing is ever
 * sent anywhere or stored — the result is computed from the state, wherever the state is.
 *
 * Every exposure (website, site tools, MCP, View) validates with these same functions, so a value
 * one of them refuses is refused by all of them, with the same words.
 */
import type {
	ExperienceAction,
	ExperienceContract,
	ExperienceIssue,
	ExperienceOutcome,
	JsonSchemaObject,
	StateReading,
} from './experience-contract.ts';

interface FieldBase {
	/** camelCase; also the query parameter's name. */
	name: string;
	label: string;
	/** What the value means, for an agent choosing one. */
	description: string;
}

export interface NumberField extends FieldBase {
	kind: 'number';
	min: number;
	max: number;
	/** Values are rounded to this step's decimals; the step itself is the UI's increment. */
	step: number;
	unit?: string;
	initial: number;
}

export interface ChoiceField extends FieldBase {
	kind: 'choice';
	options: readonly { value: string; label: string }[];
	initial: string;
}

export interface SwitchField extends FieldBase {
	kind: 'switch';
	initial: boolean;
}

export interface TextField extends FieldBase {
	kind: 'text';
	maxLength: number;
	/** A regular expression the whole value must match (JSON Schema `pattern`). */
	pattern: string;
	/** What the pattern allows, in words. */
	patternHint: string;
	initial: string;
}

export type ParameterField = NumberField | ChoiceField | SwitchField | TextField;

export type ParameterValue = number | string | boolean;
export type ParameterState = Readonly<Record<string, ParameterValue>>;

/** The query parameter a form's submitted step travels in. */
export const SUBMITTED_PARAM = 'submitted';

/** Longest single parameter value read from an address; longer ones are refused unread. */
export const MAX_PARAM_LENGTH = 256;

export interface ParameterExperienceDefinition<R> {
	id: string;
	title: string;
	summary: string;
	version: number;
	/** The website path (see `ExperienceAddressing.path`). */
	path: string;
	fields: readonly ParameterField[];
	/** Rules across fields; each broken rule is one issue (`field` may name the field to fix). */
	rules?: (state: ParameterState) => ExperienceIssue[];
	/** The deterministic result of a valid state. */
	result: (state: ParameterState) => R;
	/** The result as markdown lines, for a reader with no renderer. */
	describeResult: (result: R) => string[];
	/** A form: the result is shown once submitted, and any edit reopens it. */
	submittable?: boolean;
	/** One sentence a reader must get with every result (what it is not). */
	caveat?: string;
}

export interface ParameterFieldValue {
	name: string;
	label: string;
	kind: ParameterField['kind'];
	value: ParameterValue;
	/** The value as a person reads it: an option's label, a number with its unit. */
	display: string;
}

export interface ParameterSnapshot<R> {
	experience: string;
	version: number;
	state: ParameterState;
	fields: ParameterFieldValue[];
	/** A form only: whether the state has been submitted. */
	submitted?: boolean;
	/** The result, once there is one to show (always, unless a form is not yet submitted). */
	result?: R;
	/** The website path and query of this state. */
	path: string;
	caveat?: string;
}

const decimals = (step: number) => {
	const text = String(step);
	const point = text.indexOf('.');
	return point < 0 ? 0 : text.length - point - 1;
};

/** A unit is written after a space, except for those that sit on the number (°, %). */
const withUnit = (value: string, unit?: string) =>
	unit === undefined ? value : /^[°%]/.test(unit) ? `${value}${unit}` : `${value} ${unit}`;

export function displayValue(field: ParameterField, value: ParameterValue): string {
	if (field.kind === 'choice') return field.options.find((option) => option.value === value)?.label ?? String(value);
	if (field.kind === 'switch') return value ? 'yes' : 'no';
	if (field.kind === 'number') return withUnit(Number(value).toFixed(decimals(field.step)), field.unit);
	return String(value);
}

/**
 * One value checked against its field. Accepts the field's own type, or a string as an address
 * carries it ("12.5", "true"); refuses everything else with a sentence a person can act on.
 */
export function checkField(
	field: ParameterField,
	raw: unknown,
): { ok: true; value: ParameterValue } | { ok: false; issue: ExperienceIssue } {
	const refuse = (message: string) => ({ ok: false as const, issue: { field: field.name, message } });
	if (typeof raw === 'string' && raw.length > MAX_PARAM_LENGTH) return refuse(`${field.label}: the value is too long.`);
	switch (field.kind) {
		case 'number': {
			const number = typeof raw === 'number' ? raw : typeof raw === 'string' && raw.trim() !== '' ? Number(raw) : NaN;
			if (!Number.isFinite(number)) return refuse(`${field.label} must be a number.`);
			if (number < field.min || number > field.max) {
				return refuse(
					`${field.label} must be between ${withUnit(String(field.min), field.unit)} and ${withUnit(String(field.max), field.unit)}.`,
				);
			}
			return { ok: true, value: Number(number.toFixed(decimals(field.step))) };
		}
		case 'choice': {
			if (typeof raw !== 'string' || !field.options.some((option) => option.value === raw)) {
				return refuse(`${field.label} must be one of: ${field.options.map((option) => option.value).join(', ')}.`);
			}
			return { ok: true, value: raw };
		}
		case 'switch': {
			if (typeof raw === 'boolean') return { ok: true, value: raw };
			if (raw === 'true' || raw === '1') return { ok: true, value: true };
			if (raw === 'false' || raw === '0') return { ok: true, value: false };
			return refuse(`${field.label} must be true or false.`);
		}
		case 'text': {
			if (typeof raw !== 'string') return refuse(`${field.label} must be text.`);
			const text = raw.trim();
			if (text.length > field.maxLength) return refuse(`${field.label}: at most ${field.maxLength} characters.`);
			if (!new RegExp(`^(?:${field.pattern})$`, 'u').test(text)) return refuse(`${field.label}: ${field.patternHint}`);
			return { ok: true, value: text };
		}
	}
}

function fieldSchema(field: ParameterField): JsonSchemaObject {
	const common = { title: field.label, description: field.description };
	switch (field.kind) {
		case 'number':
			return {
				...common,
				type: 'number',
				minimum: field.min,
				maximum: field.max,
				...(field.unit ? { description: `${field.description} Unit: ${field.unit}.` } : {}),
			};
		case 'choice':
			return {
				...common,
				type: 'string',
				enum: field.options.map((option) => option.value),
				description: `${field.description} ${field.options.map((option) => `"${option.value}" = ${option.label}`).join('; ')}.`,
			};
		case 'switch':
			return { ...common, type: 'boolean' };
		case 'text':
			return {
				...common,
				type: 'string',
				maxLength: field.maxLength,
				pattern: `^(?:${field.pattern})$`,
				description: `${field.description} ${field.patternHint}`,
			};
	}
}

export type ParameterExperience<R> = ExperienceContract<ParameterState, ParameterSnapshot<R>> & {
	fields: readonly ParameterField[];
	submittable: boolean;
	/** A state read from any value (a tool's `state` argument), with what was wrong with it. */
	readState(value: unknown): StateReading<ParameterState>;
	/** What breaks the rules across fields; empty for a state that may be shown. */
	issuesOf(state: ParameterState): ExperienceIssue[];
};

export function parameterExperience<R>(definition: ParameterExperienceDefinition<R>): ParameterExperience<R> {
	const { fields } = definition;
	const submittable = definition.submittable === true;
	const byName = new Map(fields.map((field) => [field.name, field]));
	const initialState: ParameterState = Object.fromEntries([
		...fields.map((field) => [field.name, field.initial]),
		...(submittable ? [[SUBMITTED_PARAM, false]] : []),
	]);
	const issuesOf = (state: ParameterState) => definition.rules?.(state) ?? [];

	/** Merge `changes` into `base`, checking each; the rules are checked on the result. */
	function merge(base: ParameterState, changes: Record<string, unknown>): StateReading<ParameterState> {
		const next: Record<string, ParameterValue> = { ...base };
		const issues: ExperienceIssue[] = [];
		for (const [name, raw] of Object.entries(changes)) {
			const field = byName.get(name);
			if (!field) {
				issues.push({ field: name, message: `There is no parameter "${name}".` });
				continue;
			}
			const checked = checkField(field, raw);
			if (checked.ok) next[name] = checked.value;
			else issues.push(checked.issue);
		}
		if (issues.length > 0) return { state: undefined, issues };
		const broken = issuesOf(next);
		return broken.length > 0 ? { state: undefined, issues: broken } : { state: next, issues: [] };
	}

	function readState(value: unknown): StateReading<ParameterState> {
		if (typeof value !== 'object' || value === null || Array.isArray(value)) {
			return { state: undefined, issues: [{ field: '', message: 'A state is an object of parameters.' }] };
		}
		const { [SUBMITTED_PARAM]: submitted, ...values } = value as Record<string, unknown>;
		const reading = merge(initialState, values);
		if (!reading.state) return reading;
		if (!submittable) {
			return submitted === undefined
				? reading
				: { state: undefined, issues: [{ field: SUBMITTED_PARAM, message: 'This experience has no submit step.' }] };
		}
		if (submitted !== undefined && typeof submitted !== 'boolean') {
			return { state: undefined, issues: [{ field: SUBMITTED_PARAM, message: 'submitted must be true or false.' }] };
		}
		return { state: { ...reading.state, [SUBMITTED_PARAM]: submitted === true }, issues: [] };
	}

	function toParams(state: ParameterState): Record<string, string> {
		const params: Record<string, string> = {};
		for (const field of fields) {
			const value = state[field.name];
			if (value !== undefined && value !== field.initial) params[field.name] = String(value);
		}
		if (submittable && state[SUBMITTED_PARAM] === true) params[SUBMITTED_PARAM] = '1';
		return params;
	}

	/**
	 * An address is read leniently: a wrong value falls back to its initial one and is named, so a
	 * mistyped link still opens the experience and says what it could not use. A state that would
	 * break a rule falls back as a whole.
	 */
	function fromParams(params: URLSearchParams): StateReading<ParameterState> {
		const next: Record<string, ParameterValue> = { ...initialState };
		const issues: ExperienceIssue[] = [];
		for (const field of fields) {
			const raw = params.get(field.name);
			if (raw === null) continue;
			const checked = checkField(field, raw);
			if (checked.ok) next[field.name] = checked.value;
			else issues.push(checked.issue);
		}
		const broken = issuesOf(next);
		if (broken.length > 0) return { state: { ...initialState }, issues: [...issues, ...broken] };
		if (submittable) {
			const raw = params.get(SUBMITTED_PARAM);
			next[SUBMITTED_PARAM] = raw === '1' || raw === 'true';
		}
		return { state: next, issues };
	}

	const pathOf = (state: ParameterState) => {
		const query = new URLSearchParams(toParams(state)).toString();
		return query === '' ? definition.path : `${definition.path}?${query}`;
	};

	const fieldsSchema = Object.fromEntries(fields.map((field) => [field.name, fieldSchema(field)]));
	const changesSchema: JsonSchemaObject = {
		type: 'object',
		properties: fieldsSchema,
		additionalProperties: false,
		minProperties: 1,
	};

	const actions: ExperienceAction<ParameterState>[] = [
		{
			name: 'view',
			description: submittable
				? 'Read the form: every field with its value, whether it has been submitted, and the result once it has.'
				: 'Read the current parameters and the result they give.',
			inputSchema: { type: 'object', properties: {}, additionalProperties: false },
			readOnly: true,
			apply: (state) => ({ ok: true, state }),
		},
	];
	if (fields.length > 0) {
		actions.push(
			{
				name: 'set',
				description: `Change one or more parameters (${fields.map((field) => field.name).join(', ')}). Every value is checked; nothing changes if any is refused, and the answer says why.${submittable ? ' Editing reopens a submitted form.' : ''}`,
				inputSchema: changesSchema,
				readOnly: false,
				apply: (state, input): ExperienceOutcome<ParameterState> => {
					if (Object.keys(input).length === 0) {
						return { ok: false, refusal: 'invalid_input', message: 'Name at least one parameter to change.' };
					}
					const { [SUBMITTED_PARAM]: _submitted, ...current } = state;
					const reading = merge(current, input);
					if (!reading.state) {
						return {
							ok: false,
							refusal: 'invalid_input',
							message: reading.issues.map((issue) => issue.message).join(' '),
							issues: reading.issues,
						};
					}
					return { ok: true, state: submittable ? { ...reading.state, [SUBMITTED_PARAM]: false } : reading.state };
				},
			},
			{
				name: 'reset',
				description: 'Put every parameter back to its initial value.',
				inputSchema: { type: 'object', properties: {}, additionalProperties: false },
				readOnly: false,
				apply: () => ({ ok: true, state: initialState }),
			},
		);
	}
	if (submittable) {
		actions.push({
			name: 'submit',
			description:
				'Submit the form as it stands and get its result. Nothing is sent anywhere or stored; the result is computed from the fields.',
			inputSchema: { type: 'object', properties: {}, additionalProperties: false },
			readOnly: false,
			apply: (state) => {
				const issues = issuesOf(state);
				if (issues.length > 0) {
					return {
						ok: false,
						refusal: 'invalid_input',
						message: issues.map((issue) => issue.message).join(' '),
						issues,
					};
				}
				const next = { ...state, [SUBMITTED_PARAM]: true };
				return { ok: true, state: next, answer: { result: definition.result(next) } };
			},
		});
	}

	function snapshot(state: ParameterState): ParameterSnapshot<R> {
		const submitted = submittable ? state[SUBMITTED_PARAM] === true : undefined;
		const showResult = !submittable || submitted;
		return {
			experience: definition.id,
			version: definition.version,
			state,
			fields: fields.map((field) => ({
				name: field.name,
				label: field.label,
				kind: field.kind,
				value: state[field.name] ?? field.initial,
				display: displayValue(field, state[field.name] ?? field.initial),
			})),
			...(submittable ? { submitted } : {}),
			...(showResult && issuesOf(state).length === 0 ? { result: definition.result(state) } : {}),
			path: pathOf(state),
			...(definition.caveat ? { caveat: definition.caveat } : {}),
		};
	}

	function describe(shown: ParameterSnapshot<R>): string {
		const lines = [`**${definition.title}**`];
		if (shown.fields.length > 0) {
			lines.push('');
			for (const field of shown.fields) lines.push(`- ${field.label}: ${field.display}`);
		}
		if (shown.submitted === false) lines.push('', 'Not submitted yet: submit to get the result.');
		if (shown.result !== undefined) lines.push('', ...definition.describeResult(shown.result));
		if (shown.caveat) lines.push('', `_${shown.caveat}_`);
		return lines.join('\n');
	}

	return {
		id: definition.id,
		title: definition.title,
		summary: definition.summary,
		version: definition.version,
		initialState,
		stateSchema: {
			type: 'object',
			properties: {
				...fieldsSchema,
				...(submittable
					? { [SUBMITTED_PARAM]: { type: 'boolean', description: 'Whether the form was submitted.' } }
					: {}),
			},
			additionalProperties: false,
		},
		parseState: (value) => {
			const reading = readState(value);
			return reading.issues.length === 0 ? reading.state : undefined;
		},
		addressing: { path: definition.path, toParams, fromParams },
		actions,
		snapshot,
		describe,
		fields,
		submittable,
		readState,
		issuesOf,
	};
}
