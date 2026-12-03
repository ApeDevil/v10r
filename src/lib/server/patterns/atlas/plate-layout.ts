/**
 * Plate: the taxonomy as legend frames, every record a named row inside its category. The index of
 * the Atlas. Frames are filing, never composition: relationships stay lines here too.
 */
import { hierarchy, treemap, treemapSquarify } from 'd3-hierarchy';
import {
	type AtlasGuide,
	type AtlasLayout,
	type PlacedRecord,
	recordRadius,
	STAGE,
} from '#lib/ontology/atlas-layout.ts';
import type { AtlasProjection, AtlasRecord } from '#patterns/atlas-projection.ts';
import { arc, reach, recordsIn, round, type StagePoint, shorten } from './layout-geometry.ts';

const MARGIN = 20;
const MARK_LIMIT = 4.6;

interface Tile {
	group?: string;
	category?: string;
	title?: string;
	value?: number;
	children?: Tile[];
}

export function plateLayout(atlas: AtlasProjection): AtlasLayout {
	const root = hierarchy<Tile>({
		children: atlas.groups.map((group) => ({
			group: group.id,
			title: group.title,
			children: group.categories.map((category) => ({
				category: category.id,
				title: category.title,
				// Room for the category's own legend beside its records.
				value: Math.max(3, recordsIn(atlas, category.id).length) + 2.4,
			})),
		})),
	}).sum((tile) => tile.value ?? 0);
	const tiles = treemap<Tile>()
		.tile(treemapSquarify.ratio(1.35))
		.size([STAGE.width - MARGIN * 2, STAGE.height - MARGIN * 2 - 4])
		.paddingOuter(7)
		.paddingTop(22)
		.paddingInner(7)
		.round(true)(root);

	const guides: AtlasGuide[] = [];
	const records: Record<string, PlacedRecord> = {};
	const centre = new Map<string, StagePoint>();
	const scaleOf = new Map<string, number>();
	for (const groupTile of tiles.children ?? []) {
		const x = groupTile.x0 + MARGIN;
		const y = groupTile.y0 + MARGIN;
		const width = groupTile.x1 - groupTile.x0;
		const height = groupTile.y1 - groupTile.y0;
		const title = (groupTile.data.title ?? '').toUpperCase();
		const legend = title.length * 9.2 + 18;
		// The legend frame: a rectangle whose top edge the group's name interrupts.
		guides.push({
			shape: 'path',
			role: 'frame',
			d: `M${x + 14 + legend},${y + 8} H${x + width} V${y + height} H${x} V${y + 8} H${x + 10}`,
		});
		guides.push({ shape: 'text', role: 'group', x: x + 19, y: y + 12.5, text: title });
		for (const tile of groupTile.children ?? []) {
			const cx = tile.x0 + MARGIN;
			const cy = tile.y0 + MARGIN;
			const cw = tile.x1 - tile.x0;
			const ch = tile.y1 - tile.y0;
			guides.push({ shape: 'rect', role: 'category-frame', x: cx, y: cy, width: cw, height: ch });
			guides.push({
				shape: 'text',
				role: 'category',
				x: cx + 7,
				y: cy + 13,
				text: shorten(tile.data.title ?? '', (cw - 12) / 6.1),
			});
			const list = recordsIn(atlas, tile.data.category ?? '');
			const innerWidth = cw - 8;
			const innerHeight = ch - 22;
			// The column count that leaves each row the most room for its title.
			let best = { room: 0, columns: 1 };
			for (let columns = 1; columns <= 6; columns++) {
				const room = Math.min(innerWidth / columns / 132, innerHeight / Math.ceil(list.length / columns) / 16.5);
				if (room > best.room) best = { room, columns };
			}
			const slotWidth = innerWidth / best.columns;
			const slotHeight = Math.min(innerHeight / Math.ceil(list.length / best.columns), 24);
			const size = Math.max(8.6, Math.min(10.4, best.room * 10.4));
			list.forEach((record: AtlasRecord, index) => {
				const px = cx + 13 + (index % best.columns) * slotWidth;
				const py = cy + 20 + (Math.floor(index / best.columns) + 0.5) * slotHeight;
				const base = recordRadius(record.incoming);
				const scale = Math.min(base, MARK_LIMIT) / base;
				centre.set(record.id, [px, py]);
				scaleOf.set(record.id, scale);
				records[record.id] = {
					x: round(px),
					y: round(py),
					scale: round(scale),
					label: {
						text: shorten(record.title, (slotWidth - 20) / (size * 0.53)),
						x: 9,
						y: round(size * 0.34),
						anchor: 'start',
						rotate: 0,
						size: round(size),
						reach: 'far',
					},
				};
			});
		}
	}

	const byId = new Map(atlas.records.map((record) => [record.id, record]));
	const paths = atlas.relationships.map((relationship) => {
		const from = byId.get(relationship.from) as AtlasRecord;
		const to = byId.get(relationship.to) as AtlasRecord;
		return arc(
			centre.get(from.id) ?? [0, 0],
			centre.get(to.id) ?? [0, 0],
			reach(from, scaleOf.get(from.id)),
			reach(to, scaleOf.get(to.id)),
			0.18,
		);
	});

	return { perspective: 'plate', records, paths, guides };
}
