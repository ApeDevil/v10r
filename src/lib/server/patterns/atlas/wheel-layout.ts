/**
 * Wheel: records on a ring in taxonomy order, relationships bundled through the centre along the
 * taxonomy (hierarchical edge bundling). It shows which parts of the ontology lean on which.
 */
import {
	type AtlasGuide,
	type AtlasLayout,
	type PlacedRecord,
	recordRadius,
	STAGE,
} from '#lib/ontology/atlas-layout.ts';
import type { AtlasProjection } from '#patterns/atlas-projection.ts';
import { RELATIONSHIP_TYPES } from '#patterns/schema.ts';
import { bundle, recordsIn, round, type StagePoint, shorten } from './layout-geometry.ts';

const RADIUS = 322;
const CATEGORY_GAP = 0.9;
const GROUP_GAP = 2.4;
const MARK_LIMIT = 5.4;

export function wheelLayout(atlas: AtlasProjection): AtlasLayout {
	// Left of centre: the right margin is where a selected record's card opens, clear of the ring.
	const cx = STAGE.width / 2 - 116;
	const cy = STAGE.height / 2 + 4;
	const slot = new Map<string, number>();
	const categorySpan = new Map<string, [number, number]>();
	const groupSpan = new Map<string, [number, number]>();
	let cursor = 0;
	for (const group of atlas.groups) {
		const start = cursor;
		for (const category of group.categories) {
			const first = cursor;
			for (const record of recordsIn(atlas, category.id)) slot.set(record.id, cursor++);
			categorySpan.set(category.id, [first, cursor - 1]);
			cursor += CATEGORY_GAP;
		}
		groupSpan.set(group.id, [start, cursor - CATEGORY_GAP - 1]);
		cursor += GROUP_GAP;
	}
	const total = cursor;
	const angle = (position: number) => (position / total) * Math.PI * 2 - Math.PI / 2 + 0.02;
	const at = (theta: number, radius: number): StagePoint => [
		cx + radius * Math.cos(theta),
		cy + radius * Math.sin(theta),
	];
	const middle = (span: [number, number]) => angle((span[0] + span[1]) / 2);
	const sweep = (from: number, to: number, radius: number, clockwise = true) => {
		const [x0, y0] = at(from, radius);
		const [x1, y1] = at(to, radius);
		const large = Math.abs(to - from) > Math.PI ? 1 : 0;
		return `M${round(x0)},${round(y0)} A${radius},${radius} 0 ${large} ${clockwise ? 1 : 0} ${round(x1)},${round(y1)}`;
	};

	const guides: AtlasGuide[] = [];
	for (const group of atlas.groups) {
		const span = groupSpan.get(group.id) ?? [0, 0];
		const from = angle(span[0] - 0.5);
		const to = angle(span[1] + 0.5);
		guides.push({ shape: 'path', role: 'group-arc', d: sweep(from, to, RADIUS + 142) });
		// Text on the lower half runs the other way round, so it is never upside down.
		const below = Math.sin(middle(span)) > 0;
		guides.push({
			shape: 'text',
			role: 'group',
			x: 0,
			y: below ? 9 : 0,
			text: group.title.toUpperCase(),
			anchor: 'middle',
			along: below ? sweep(to, from, RADIUS + 154, false) : sweep(from, to, RADIUS + 154),
		});
	}
	for (const category of atlas.groups.flatMap((group) => group.categories)) {
		const span = categorySpan.get(category.id) ?? [0, 0];
		guides.push({
			shape: 'path',
			role: 'category-arc',
			d: sweep(angle(span[0] - 0.35), angle(span[1] + 0.35), RADIUS - 9),
		});
	}

	const records: Record<string, PlacedRecord> = {};
	for (const record of atlas.records) {
		const theta = angle(slot.get(record.id) ?? 0);
		const [x, y] = at(theta, RADIUS);
		const right = Math.cos(theta) >= 0;
		const base = recordRadius(record.incoming);
		records[record.id] = {
			x: round(x),
			y: round(y),
			scale: round(Math.min(base, MARK_LIMIT) / base),
			label: {
				text: shorten(record.title, 28),
				x: right ? 10 : -10,
				y: 2.8,
				anchor: right ? 'start' : 'end',
				rotate: round((theta * 180) / Math.PI + (right ? 0 : 180)),
				size: 9,
				reach: 'far',
			},
		};
	}

	const byId = new Map(atlas.records.map((record) => [record.id, record]));
	const paths = atlas.relationships.map((relationship) => {
		const a = byId.get(relationship.from);
		const b = byId.get(relationship.to);
		if (!a || !b) return '';
		const from = angle(slot.get(a.id) ?? 0);
		const to = angle(slot.get(b.id) ?? 0);
		const points: StagePoint[] = [at(from, RADIUS - 14)];
		if (a.category === b.category) points.push(at((from + to) / 2, RADIUS * 0.86));
		else {
			points.push(at(middle(categorySpan.get(a.category) ?? [0, 0]), RADIUS * 0.66));
			if (a.group === b.group) points.push(at(middle(groupSpan.get(a.group) ?? [0, 0]), RADIUS * 0.5));
			else
				points.push(
					at(middle(groupSpan.get(a.group) ?? [0, 0]), RADIUS * 0.34),
					[cx, cy],
					at(middle(groupSpan.get(b.group) ?? [0, 0]), RADIUS * 0.34),
				);
			points.push(at(middle(categorySpan.get(b.category) ?? [0, 0]), RADIUS * 0.66));
		}
		points.push(at(to, RADIUS - 14));
		return bundle(points, 0.82);
	});

	// A cartouche in the free corner: how many relationships of each type the ring carries.
	const tally = RELATIONSHIP_TYPES.map((type) => ({
		type,
		count: atlas.relationships.filter((relationship) => relationship.type === type).length,
	}));
	const corner = { x: STAGE.width - 26, y: STAGE.height - 30 - tally.length * 15 };
	guides.push({ shape: 'text', role: 'band-name', x: corner.x, y: corner.y - 8, text: 'RELATIONSHIPS', anchor: 'end' });
	tally.forEach((entry, index) => {
		guides.push({
			shape: 'text',
			role: 'band-note',
			x: corner.x,
			y: corner.y + 10 + index * 15,
			text: `${entry.count} ${entry.type.replace('_', ' ')}`,
			anchor: 'end',
		});
	});

	return { perspective: 'wheel', records, paths, guides };
}
