/**
 * What the product browser shows for one address: the ancestor trail and the glyphs on the
 * main part of the stage. The address is the only navigation state; a view is derived from it
 * and from the class list, so a deep link, a reload and the back button all land on the same
 * picture.
 *
 * - no class in the address → the root class alone, nothing unfolded;
 * - a class with children → the class steps into the trail, its children are shown;
 * - a class without children → the class alone, its ancestors in the trail.
 */
import { childClasses, type ProductClass, parentClassId } from './heat-pump-taxonomy.ts';

export interface ClassView {
	/** The class the address names; absent at the browser's entry. */
	current?: ProductClass;
	/** Ancestors, outermost first, ending with the current class when it is unfolded. */
	trail: ProductClass[];
	/** The classes on the main part of the stage. */
	shown: ProductClass[];
	/** Whether the shown classes are choices (links) or the one class the address names. */
	unfolded: boolean;
}

/** The view for a class id, or `undefined` when no such class exists. An empty id is the entry. */
export function classView(classes: readonly ProductClass[], id: string): ClassView | undefined {
	const roots = classes.filter((productClass) => parentClassId(productClass.id) === undefined);
	if (id === '') return { trail: [], shown: roots, unfolded: false };
	const current = classes.find((productClass) => productClass.id === id);
	if (!current) return undefined;
	const ancestors: ProductClass[] = [];
	for (let parent = parentClassId(id); parent !== undefined; parent = parentClassId(parent)) {
		const found = classes.find((productClass) => productClass.id === parent);
		if (found) ancestors.unshift(found);
	}
	const children = childClasses(classes, id);
	return children.length > 0
		? { current, trail: [...ancestors, current], shown: children, unfolded: true }
		: { current, trail: ancestors, shown: [current], unfolded: false };
}

/** The address one step up from a view: the parent's, or the entry's. `undefined` at the entry. */
export function upFrom(view: ClassView): string | undefined {
	if (!view.current) return undefined;
	return parentClassId(view.current.id) ?? '';
}
