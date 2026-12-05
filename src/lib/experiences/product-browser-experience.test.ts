import { describe, expect, it } from 'vitest';
import { HEAT_PUMP_CLASSES } from '#lib/showcases/3d/product-browser/heat-pump-taxonomy.ts';
import { runExperienceAction } from './experience-contract.ts';
import {
	classPathLabel,
	PRODUCT_BROWSER_EXPERIENCE as experience,
	findProductClasses,
} from './product-browser-experience.ts';

const run = (classId: string, name: string, input: unknown = {}) =>
	runExperienceAction(experience, { classId }, name, input);

describe('the product browser contract', () => {
	it('the entry shows the root classes, unfolded nowhere', () => {
		const snapshot = experience.snapshot(experience.initialState);
		expect(snapshot.current).toBeUndefined();
		expect(snapshot.shown.map((entry) => entry.id)).toEqual(['heat-pump']);
		expect(snapshot.up).toBeUndefined();
		expect(snapshot.path).toBe('/showcases/3d/product-browser');
	});

	it('a class with kinds unfolds into them and steps into the trail', () => {
		const snapshot = experience.snapshot({ classId: 'heat-pump/air-to-water' });
		expect(snapshot.unfolded).toBe(true);
		expect(snapshot.trail.map((entry) => entry.id)).toEqual(['heat-pump', 'heat-pump/air-to-water']);
		expect(snapshot.shown).toHaveLength(4);
		expect(snapshot.up).toEqual({ classId: 'heat-pump' });
	});

	it('a class without kinds is shown alone, with its note', () => {
		const snapshot = experience.snapshot({ classId: 'heat-pump/flexible-heat-source' });
		expect(snapshot.unfolded).toBe(false);
		expect(snapshot.shown.map((entry) => entry.id)).toEqual(['heat-pump/flexible-heat-source']);
		expect(snapshot.current?.depiction).toBe('provisional');
		expect(snapshot.current?.note).toBeTruthy();
	});

	it('every class in the hierarchy is a state, and its snapshot names it', () => {
		for (const productClass of HEAT_PUMP_CLASSES) {
			expect(experience.parseState({ classId: productClass.id })).toEqual({ classId: productClass.id });
			expect(experience.snapshot({ classId: productClass.id }).state.classId).toBe(productClass.id);
		}
	});

	it('parseState refuses what it does not know', () => {
		expect(experience.parseState({ classId: 'heat-pump/nuclear' })).toBeUndefined();
		expect(experience.parseState({ classId: 3 })).toBeUndefined();
		expect(experience.parseState(null)).toBeUndefined();
	});

	it('open moves to a class, and refuses an unknown one with close matches', () => {
		expect(run('', 'open', { classId: 'heat-pump/brine-to-water' })).toEqual({
			ok: true,
			state: { classId: 'heat-pump/brine-to-water' },
		});
		const refused = run('', 'open', { classId: 'heat-pump/air-to-water/splitt' });
		expect(refused.ok).toBe(false);
		if (!refused.ok) expect(refused.refusal).toBe('not_found');
		expect(run('', 'open', {}).ok).toBe(false);
	});

	it('up collapses into the parent and refuses at the entry', () => {
		expect(run('heat-pump/air-to-water/split', 'up')).toEqual({
			ok: true,
			state: { classId: 'heat-pump/air-to-water' },
		});
		expect(run('heat-pump', 'up')).toEqual({ ok: true, state: { classId: '' } });
		const refused = run('', 'up');
		expect(refused.ok === false && refused.refusal).toBe('at_root');
	});

	it('view and find change nothing', () => {
		expect(run('heat-pump', 'view')).toEqual({ ok: true, state: { classId: 'heat-pump' } });
		const found = run('heat-pump', 'find', { query: 'brine' });
		expect(found.ok && found.state).toEqual({ classId: 'heat-pump' });
	});

	it('an unknown action is a refusal, never a throw', () => {
		expect(run('', 'delete').ok).toBe(false);
	});

	it('read-only actions are marked so, moves are not', () => {
		const readOnly = Object.fromEntries(experience.actions.map((action) => [action.name, action.readOnly]));
		expect(readOnly).toEqual({ view: true, open: false, up: false, find: true });
	});
});

describe('finding classes', () => {
	it('every word must match; fewer levels and fewer extra words first', () => {
		expect(findProductClasses('split outdoor')[0].id).toBe('heat-pump/air-to-water/split/outdoor-unit');
		expect(findProductClasses('brine')[0].id).toBe('heat-pump/brine-to-water');
		expect(findProductClasses('air')[0].id).toBe('heat-pump/air-to-water');
		expect(findProductClasses('nothing like this')).toEqual([]);
		expect(findProductClasses('   ')).toEqual([]);
	});

	it('names a class by its place, since labels repeat', () => {
		expect(classPathLabel('heat-pump/air-to-water/split/indoor-unit')).toBe(
			'Heat Pump › Air-to-Water › Split › Indoor Unit',
		);
	});
});

describe('description for readers without a renderer', () => {
	it('lists the kinds with their ids and carries the caveat', () => {
		const text = experience.describe(experience.snapshot({ classId: 'heat-pump/air-to-water' }));
		expect(text).toContain('Heat Pump › Air-to-Water');
		expect(text).toContain('`heat-pump/air-to-water/split`');
		expect(text).toContain('illustrative');
	});
});
