/**
 * The Ontology Atlas's drawing vocabulary: its perspectives and the shape of a layout.
 *
 * An Atlas perspective is one way of DRAWING the whole ontology (where each record sits on the
 * stage). It is a different thing from an Explorer perspective (`#patterns/explorer-vocabulary.ts`),
 * which is one way of READING a single record; the two never share a URL parameter.
 *
 * A layout holds geometry and no meaning: it places the records and relationships of the Atlas
 * projection (`#patterns/atlas-projection.ts`), index for index, and adds the guides a perspective
 * needs to be read (bands, frames, arcs, captions). Client-safe: types and plain values only.
 */

export const ATLAS_PERSPECTIVES = ['constellation', 'strata', 'wheel', 'plate', 'anatomy'] as const;
export type AtlasPerspective = (typeof ATLAS_PERSPECTIVES)[number];

/** The perspectives drawn on the stage; Anatomy opens one record instead. */
export const STAGE_PERSPECTIVES = ['constellation', 'strata', 'wheel', 'plate'] as const;
export type StagePerspective = (typeof STAGE_PERSPECTIVES)[number];

export const OPENING_PERSPECTIVE = 'constellation' satisfies StagePerspective;

/** Where the reader's own choice of stage perspective is kept, per device. */
export const ATLAS_PERSPECTIVE_COOKIE = 'atlas-perspective';

export function isStagePerspective(value: string): value is StagePerspective {
	return (STAGE_PERSPECTIVES as readonly string[]).includes(value);
}

/** How each perspective is named and what it is for, the same wherever it is offered. */
export const ATLAS_PERSPECTIVE_TEXT: Record<AtlasPerspective, { label: string; icon: string; question: string }> = {
	strata: {
		label: 'Strata',
		icon: 'i-lucide-layers',
		question:
			'What rests on what? Filed across, depth upward. Whatever a record builds on or may be made of lies below it; dashed and dotted lines are parts it takes only on a condition or by choice, so not everything beneath a record is mandatory.',
	},
	wheel: {
		label: 'Wheel',
		icon: 'i-lucide-circle-dashed',
		question:
			'Which parts of the ontology lean on which? Filed around the ring, relationships bundled through the centre.',
	},
	plate: {
		label: 'Plate',
		icon: 'i-lucide-layout-grid',
		question: 'Where is everything? Every record named inside its category frame.',
	},
	constellation: {
		label: 'Constellation',
		icon: 'i-lucide-sparkles',
		question:
			'What clusters, and around which hubs? Only the lines are relationships: distance between unlinked records means nothing.',
	},
	anatomy: {
		label: 'Anatomy',
		icon: 'i-lucide-bone',
		question: 'What is one record made of, what does it stand on, and what has been shown about it?',
	},
};

/** The drawing surface every stage layout fills. */
export const STAGE = { width: 1600, height: 1000 } as const;

/** A record's mark radius before a layout's scale: more arrivals, a larger mark. */
export function recordRadius(incoming: number): number {
	return 3.9 + Math.sqrt(incoming) * 1.9;
}

/** When a label is worth its ink: always, once the reader has zoomed in a little, or only up close. */
export type LabelReach = 'far' | 'mid' | 'near';

export interface RecordLabel {
	text: string;
	/** Offset from the record's centre. */
	x: number;
	y: number;
	anchor: 'start' | 'middle' | 'end';
	/** Degrees, about the record's centre. */
	rotate: number;
	size: number;
	reach: LabelReach;
}

export interface PlacedRecord {
	x: number;
	y: number;
	/** Multiplies `recordRadius`. */
	scale: number;
	label: RecordLabel;
	/** Constellation only: which drawn figure (set of linked records) the record belongs to. */
	figure?: number;
}

/** What a perspective draws beside records and relationships; `role` names its style. */
export type AtlasGuide =
	| { shape: 'rect'; role: string; x: number; y: number; width: number; height: number }
	| { shape: 'line'; role: string; x1: number; y1: number; x2: number; y2: number }
	| { shape: 'path'; role: string; d: string }
	| {
			shape: 'text';
			role: string;
			x: number;
			y: number;
			text: string;
			anchor?: 'start' | 'middle' | 'end';
			rotate?: number;
			/** A path the text follows instead of sitting at x/y. */
			along?: string;
	  };

export interface AtlasLayout {
	perspective: StagePerspective;
	/** By record id: every record of the projection, exactly once. */
	records: Record<string, PlacedRecord>;
	/** One path per relationship of the projection, in its order, drawn from holder to target. */
	paths: string[];
	guides: AtlasGuide[];
}
