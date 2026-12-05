import { describe, expect, it } from 'vitest';
import { HEAT_PUMP_CLASSES } from '#lib/showcases/3d/product-browser/heat-pump-taxonomy.ts';
import {
	addressOf,
	assistantHandoffLinks,
	handoffPrompt,
	MAX_ADDRESS_LENGTH,
	readAddress,
	stateQuery,
} from './experience-address.ts';
import { HEAT_FLOW_CALCULATOR_EXPERIENCE } from './heat-flow-calculator-experience.ts';
import { PIPE_SPECIFICATION_EXPERIENCE } from './pipe-specification-experience.ts';
import { PRODUCT_BROWSER_EXPERIENCE } from './product-browser-experience.ts';
import { EXPERIENCE_CONTRACTS } from './reference-experiences.ts';

const read = (address: string) => readAddress(EXPERIENCE_CONTRACTS, address);

describe('state ↔ address', () => {
	it('every product-browser state survives the round trip through its address', () => {
		for (const classId of ['', ...HEAT_PUMP_CLASSES.map((productClass) => productClass.id)]) {
			const reading = read(addressOf(PRODUCT_BROWSER_EXPERIENCE, { classId }));
			expect(reading.contract?.id).toBe('product-browser');
			expect(reading.state).toEqual({ classId });
		}
	});

	it('every reference experience survives the round trip from its initial state', () => {
		for (const contract of EXPERIENCE_CONTRACTS) {
			const reading = read(addressOf(contract, contract.initialState));
			expect(reading.contract?.id, contract.id).toBe(contract.id);
			expect(reading.state, contract.id).toEqual(contract.initialState);
			expect(reading.issues, contract.id).toEqual([]);
		}
	});

	it('a changed parameter state survives the round trip, and initial values stay out of the query', () => {
		const state = { ...HEAT_FLOW_CALCULATOR_EXPERIENCE.initialState, output: 12.5, flow: 45 };
		expect(stateQuery(HEAT_FLOW_CALCULATOR_EXPERIENCE, state)).toBe('?output=12.5&flow=45');
		expect(read(addressOf(HEAT_FLOW_CALCULATOR_EXPERIENCE, state)).state).toEqual(state);
		expect(stateQuery(HEAT_FLOW_CALCULATOR_EXPERIENCE, HEAT_FLOW_CALCULATOR_EXPERIENCE.initialState)).toBe('');
	});

	it('only path and query count: any origin, a locale prefix, a trailing slash', () => {
		const want = { classId: 'heat-pump/air-to-water/split' };
		expect(read('https://www.v10r.dev/showcases/3d/product-browser/heat-pump/air-to-water/split').state).toEqual(want);
		expect(read('http://localhost:5173/de/showcases/3d/product-browser/heat-pump/air-to-water/split/').state).toEqual(
			want,
		);
		expect(read('/ru/showcases/3d/product-browser/heat-pump/air-to-water/split').state).toEqual(want);
		expect(read('https://www.v10r.dev/de/showcases/3d/product-browser').state).toEqual({ classId: '' });
		expect(read('https://preview.example/de/showcases/experiences/heat-flow-calculator?flow=50').state).toMatchObject({
			flow: 50,
		});
	});

	it('the longest matching path wins (the glyph sheet is not a product class)', () => {
		const reading = read('https://www.v10r.dev/showcases/3d/product-browser/glyphs');
		expect(reading.contract?.id).toBe('product-browser');
		expect(reading.state).toBeUndefined();
		expect(reading.issues[0].field).toBe('address');
	});

	it('refuses with a reason what is not an experience address', () => {
		for (const address of [
			'',
			'   ',
			'heat-pump/air-to-water/split',
			'javascript:alert(1)',
			'ftp://www.v10r.dev/showcases/experiences/lit-cube',
			'https://www.v10r.dev/showcases/3d/mcp',
			'/showcases/experiences/unknown',
			`/${'a'.repeat(MAX_ADDRESS_LENGTH + 1)}`,
			'/showcases/3d/product-browser/%E0%A4%A',
		]) {
			const reading = read(address);
			expect(reading.state, address).toBeUndefined();
			expect(reading.issues.length, address).toBeGreaterThan(0);
			expect(reading.issues[0].message, address).toMatch(/\w/);
		}
	});

	it('names broken percent-encoding as such', () => {
		expect(read('/showcases/3d/product-browser/%E0%A4%A').issues[0].message).toMatch(/percent-encoding/);
	});

	it('reads a parameter address leniently: wrong values fall back and are named', () => {
		const reading = read('/showcases/experiences/heat-flow-calculator?output=abc&flow=40&spread=999');
		expect(reading.state).toMatchObject({ output: 8, flow: 40, spread: 5 });
		expect(reading.issues.map((issue) => issue.field).sort()).toEqual(['output', 'spread']);
	});

	it('a state that breaks a rule falls back as a whole', () => {
		const reading = read('/showcases/experiences/heat-flow-calculator?flow=30&source=25');
		expect(reading.state).toEqual(HEAT_FLOW_CALCULATOR_EXPERIENCE.initialState);
		expect(reading.issues.length).toBeGreaterThan(0);
	});

	it('an over-long parameter value is refused unread', () => {
		const reading = read(`/showcases/experiences/pipe-specification?circuit=${'a'.repeat(300)}`);
		expect(reading.state).toEqual(PIPE_SPECIFICATION_EXPERIENCE.initialState);
		expect(reading.issues[0].field).toBe('circuit');
	});

	it('handoff links carry the address inside a prompt', () => {
		const address = addressOf(PRODUCT_BROWSER_EXPERIENCE, { classId: 'heat-pump' });
		const prompt = handoffPrompt(PRODUCT_BROWSER_EXPERIENCE, address);
		expect(prompt).toContain(address);
		const links = assistantHandoffLinks(prompt);
		expect(new URL(links.chatgpt).searchParams.get('q')).toBe(prompt);
		expect(new URL(links.claude).hostname).toBe('claude.ai');
	});
});
