import { describe, expect, it } from 'vitest';
import { classView, upFrom } from './class-view.ts';
import { childClasses, HEAT_PUMP_CLASSES } from './heat-pump-taxonomy.ts';

const view = (id: string) => {
	const found = classView(HEAT_PUMP_CLASSES, id);
	if (!found) throw new Error(`no view for ${id}`);
	return found;
};
const ids = (classes: { id: string }[]) => classes.map((productClass) => productClass.id);

describe('classView', () => {
	it('shows the root class alone at the entry, nothing unfolded and no trail', () => {
		expect(ids(view('').shown)).toEqual(['heat-pump']);
		expect(view('').trail).toEqual([]);
		expect(view('').current).toBeUndefined();
	});

	it('puts a class with children into the trail and shows its children', () => {
		const unfolded = view('heat-pump');
		expect(unfolded.unfolded).toBe(true);
		expect(ids(unfolded.trail)).toEqual(['heat-pump']);
		expect(ids(unfolded.shown)).toEqual(ids(childClasses(HEAT_PUMP_CLASSES, 'heat-pump')));
	});

	it('shows a class without children alone, its ancestors outermost first in the trail', () => {
		const leaf = HEAT_PUMP_CLASSES.find(
			(productClass) =>
				productClass.id.split('/').length === 3 && childClasses(HEAT_PUMP_CLASSES, productClass.id).length === 0,
		);
		if (!leaf) throw new Error('the reference hierarchy has a third level');
		const [root, middle] = [leaf.id.split('/')[0], leaf.id.split('/').slice(0, 2).join('/')];
		expect(ids(view(leaf.id).trail)).toEqual([root, middle]);
		expect(ids(view(leaf.id).shown)).toEqual([leaf.id]);
		expect(view(leaf.id).unfolded).toBe(false);
	});

	it('has a view for every class, and none for an address that names no class', () => {
		for (const productClass of HEAT_PUMP_CLASSES) expect(classView(HEAT_PUMP_CLASSES, productClass.id)).toBeDefined();
		expect(classView(HEAT_PUMP_CLASSES, 'heat-pump/steam')).toBeUndefined();
	});

	it('works from the slice of classes one address shows, as the page receives it', () => {
		const whole = view('heat-pump/air-to-water');
		const slice = [...whole.trail, ...whole.shown];
		expect(classView(slice, 'heat-pump/air-to-water')).toEqual(whole);
	});
});

describe('upFrom', () => {
	it('leads from every class back to the entry, one parent at a time', () => {
		for (const productClass of HEAT_PUMP_CLASSES) {
			let at: string | undefined = productClass.id;
			let steps = 0;
			while (at !== undefined && at !== '') {
				at = upFrom(view(at));
				steps++;
			}
			expect(at).toBe('');
			expect(steps).toBe(productClass.id.split('/').length);
		}
		expect(upFrom(view(''))).toBeUndefined();
	});
});
