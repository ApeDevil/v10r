/**
 * Where a class view's glyphs stand: a band of small ancestors along the top, and the shown
 * classes in rows below it. Pure geometry in picture units, shared by the glyph layout (what
 * both render backends draw) and the HTML controls laid over it, so a link is exactly where its
 * glyph is.
 *
 * A glyph gets room by what it has to say, not a fixed cell: an arrangement of units (level
 * G3) is drawn larger than a single unit and takes more of a row, and a class shown alone is
 * drawn largest. Fewer columns wrap rows; nothing is shrunk to fit.
 */
import type { GlyphLibrary } from '#lib/glyphs/glyph-definition.ts';
import { poseOf } from '#lib/glyphs/glyph-pose.ts';
import { type GlyphLayout, glyphCorrespondence, type LayoutItem } from '#lib/glyphs/glyph-transition.ts';
import { GLYPH_FRAME, pictureOffset } from '#lib/glyphs/isometric-projection.ts';
import { SVG_UNITS } from '#lib/glyphs/svg-backend.ts';
import type { ClassView } from './class-view.ts';
import { parentClassId } from './heat-pump-taxonomy.ts';

/** How many single-unit glyphs fit across the stage. */
export const STAGE_COLUMNS = { narrow: 2, wide: 4.6 } as const;
export type StageWidth = keyof typeof STAGE_COLUMNS;

/** Picture units one single-unit glyph takes across, and the room under it for its label. */
const COLUMN = 1.6;
const LABEL_ROOM = 0.46;
/** The ancestor band: its height, the scale of its glyphs, the distance between them. */
const TRAIL_BAND = 0.72;
const TRAIL_SCALE = 0.3;
const TRAIL_STEP = 1.02;
/**
 * How much larger than a single unit an arrangement of units is drawn. On a narrow stage it
 * takes one of the two columns like any other glyph: two arrangements side by side can be
 * compared, and one per row made a phone scroll past each to see the next.
 */
const ARRANGEMENT_SCALE = { narrow: 1, wide: 1.5 } as const;
/** How much larger a class shown alone is drawn. */
const ALONE_SCALE = 1.7;

/** A rectangle on the stage, in percent of its width and height: where an HTML control goes. */
export interface StageBox {
	left: number;
	top: number;
	width: number;
	height: number;
}

export interface ClassStage {
	layout: GlyphLayout;
	/** Picture box: min x, min y, width, height, in picture units. */
	box: [number, number, number, number];
	/** The square each glyph is drawn in, by layout item key: where a glyph drawn on its own goes. */
	glyphs: Map<string, StageBox>;
	/** Where each class's control goes, by class id. */
	trail: Map<string, StageBox>;
	shown: Map<string, StageBox>;
}

export const stageViewBox = (box: ClassStage['box']): string =>
	box.map((value) => Math.round(value * SVG_UNITS)).join(' ');

export function classStage(view: ClassView, library: GlyphLibrary, width: StageWidth): ClassStage {
	const columns = STAGE_COLUMNS[width];
	const across = columns * COLUMN;
	const scaleOf = (glyph: string): number =>
		view.shown.length === 1 && !view.unfolded
			? Math.min(ALONE_SCALE, columns * 0.85)
			: library.get(glyph)?.level === 'G3'
				? ARRANGEMENT_SCALE[width]
				: 1;

	// Rows: fill each to the stage's width, then centre it.
	const rows: { id: string; glyph: string; scale: number }[][] = [[]];
	let used = 0;
	for (const shown of view.shown) {
		const scale = scaleOf(shown.glyph);
		if (used + scale > columns + 1e-9 && rows[rows.length - 1].length > 0) {
			rows.push([]);
			used = 0;
		}
		rows[rows.length - 1].push({ id: shown.id, glyph: shown.glyph, scale });
		used += scale;
	}

	const items: LayoutItem[] = [];
	const glyphs = new Map<string, StageBox>();
	const trail = new Map<string, StageBox>();
	const shown = new Map<string, StageBox>();
	const height =
		TRAIL_BAND +
		rows.reduce((sum, row) => sum + Math.max(...row.map((item) => item.scale)) * GLYPH_FRAME + LABEL_ROOM, 0);
	const percent = (left: number, top: number, wide: number, high: number): StageBox => ({
		left: ((left + across / 2) / across) * 100,
		top: (top / height) * 100,
		width: (wide / across) * 100,
		height: (high / height) * 100,
	});

	/** One glyph standing with its cell's centre at (`x`, `y`) of the picture. */
	const stand = (item: Omit<LayoutItem, 'slot'>, x: number, y: number, scale: number) => {
		items.push({ ...item, slot: { origin: pictureOffset(x, y), scale } });
		const side = scale * GLYPH_FRAME;
		glyphs.set(item.key, percent(x - side / 2, y - side / 2, side, side));
	};

	view.trail.forEach((ancestor, index) => {
		const x = -across / 2 + TRAIL_STEP / 2 + index * TRAIL_STEP;
		// An ancestor is drawn small, so without its detail: it only has to be recognised.
		stand(
			{ key: ancestor.id, pose: poseOf(library, ancestor.glyph, { compact: true }) },
			x - TRAIL_STEP / 2 + 0.26,
			TRAIL_BAND / 2,
			TRAIL_SCALE,
		);
		trail.set(ancestor.id, percent(x - TRAIL_STEP / 2, 0, TRAIL_STEP, TRAIL_BAND));
	});

	let top = TRAIL_BAND;
	for (const row of rows) {
		const tall = Math.max(...row.map((item) => item.scale)) * GLYPH_FRAME;
		let left = -(row.reduce((sum, item) => sum + item.scale, 0) * COLUMN) / 2;
		for (const item of row) {
			const wide = item.scale * COLUMN;
			const parent = parentClassId(item.id);
			const parentGlyph = view.trail.find((ancestor) => ancestor.id === parent)?.glyph;
			stand(
				{
					key: item.id,
					pose: poseOf(library, item.glyph),
					...(parent !== undefined && parentGlyph !== undefined
						? { emerges: { from: parent, continues: glyphCorrespondence(library, parentGlyph, item.glyph) } }
						: {}),
				},
				left + wide / 2,
				// Glyphs of one row stand on one line, whatever their scale.
				top + tall - (item.scale * GLYPH_FRAME) / 2,
				item.scale,
			);
			shown.set(item.id, percent(left, top, wide, tall + LABEL_ROOM));
			left += wide;
		}
		top += tall + LABEL_ROOM;
	}
	return { layout: { items }, box: [-across / 2, 0, across, height], glyphs, trail, shown };
}
