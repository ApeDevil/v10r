/**
 * The stage layouts of the Ontology Atlas, one per stage perspective, each computed only when its
 * perspective is asked for and then kept: the registry is fixed for the life of the process, so a
 * layout is a function of the projection alone.
 */
import type { AtlasLayout, StagePerspective } from '#lib/ontology/atlas-layout.ts';
import type { AtlasProjection } from '#patterns/atlas-projection.ts';
import { constellationLayout } from './constellation-layout.ts';
import { plateLayout } from './plate-layout.ts';
import { strataLayout } from './strata-layout.ts';
import { wheelLayout } from './wheel-layout.ts';

const LAYOUTS: Record<StagePerspective, (atlas: AtlasProjection) => AtlasLayout> = {
	strata: strataLayout,
	wheel: wheelLayout,
	plate: plateLayout,
	constellation: constellationLayout,
};

const kept = new WeakMap<AtlasProjection, Map<StagePerspective, AtlasLayout>>();

export function atlasLayout(atlas: AtlasProjection, perspective: StagePerspective): AtlasLayout {
	const layouts = kept.get(atlas) ?? new Map<StagePerspective, AtlasLayout>();
	kept.set(atlas, layouts);
	let layout = layouts.get(perspective);
	if (!layout) {
		layout = LAYOUTS[perspective](atlas);
		layouts.set(perspective, layout);
	}
	return layout;
}
