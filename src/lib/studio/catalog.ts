/**
 * Studio catalog — the single source of truth for the /studio hub, the nav dropdown and the
 * sitemap.
 *
 * Studio is where v10r's interactive engineering tools live. Each **area** is one tool with
 * its own overview and working modes; Architecture Engineering is the first. Adding an area
 * means one entry in `studioAreas` plus its routes under `(public)/studio/<id>/`.
 *
 * Copy is stored as Paraglide message-function references (`LabelFn`, the `nav.ts`
 * convention) so consumers resolve the current locale at render time.
 */
import type { LabelFn } from '#lib/nav/types.ts';
import * as m from '#lib/paraglide/messages.js';

export type StudioModeSlug = 'explore' | 'design' | 'engineer';
export type StudioAreaId = 'architecture';

export interface StudioMode {
	/** URL segment under the area: `/studio/<area>/<slug>`. */
	slug: StudioModeSlug;
	icon: string;
	label: LabelFn;
}

export interface StudioArea {
	/** URL key under `/studio/`. */
	id: StudioAreaId;
	icon: string;
	title: LabelFn;
	modes: StudioMode[];
}

export const studioAreas: StudioArea[] = [
	{
		id: 'architecture',
		icon: 'i-lucide-network',
		title: m.studio_architecture_title,
		modes: [
			{
				slug: 'explore',
				icon: 'i-lucide-compass',
				label: m.studio_mode_explore,
			},
			{
				slug: 'design',
				icon: 'i-lucide-pencil-ruler',
				label: m.studio_mode_design,
			},
			{
				slug: 'engineer',
				icon: 'i-lucide-shield-check',
				label: m.studio_mode_engineer,
			},
		],
	},
];

export function studioAreaHref(area: StudioArea): `/studio/${string}` {
	return `/studio/${area.id}`;
}

export function studioModeHref(area: StudioArea, mode: StudioMode): `/studio/${string}` {
	return `/studio/${area.id}/${mode.slug}`;
}

export function findStudioArea(id: string): StudioArea | undefined {
	return studioAreas.find((area) => area.id === id);
}

/** Every Studio page path: the hub, each area overview and each mode. */
export function studioPaths(): string[] {
	return [
		'/studio',
		...studioAreas.flatMap((area) => [studioAreaHref(area), ...area.modes.map((mode) => studioModeHref(area, mode))]),
	];
}
