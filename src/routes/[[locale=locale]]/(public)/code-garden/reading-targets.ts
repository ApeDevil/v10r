/**
 * What on `/code-garden` can be read aloud: the introduction and the sections whose prose carries
 * the doctrine. Each entry is an element id the page draws; a control reads exactly those elements,
 * in this order. Short labels, links, tables, drawings and code are not reading targets, and a
 * perspective made of code and its captions (Expression) has none. Another page opts in with its
 * own inventory; nothing here applies elsewhere.
 */
import type { GardenPerspectiveId } from './perspectives.ts';

export const GARDEN_INTRO_TARGETS = ['garden-intro', 'garden-credo'] as const;

/** The prose sections of each perspective, as the ids of their `<section>` elements. */
export const GARDEN_READING_SECTIONS = {
	philosophy: ['garden-lead', 'garden-facets'],
	structure: ['garden-levels'],
	knowledge: ['garden-knowledge'],
	expression: [],
	cultivation: ['garden-cycle'],
	health: ['garden-signals', 'garden-evidence'],
} as const satisfies Record<GardenPerspectiveId, readonly string[]>;

export type GardenReadingSection = (typeof GARDEN_READING_SECTIONS)[GardenPerspectiveId][number];
