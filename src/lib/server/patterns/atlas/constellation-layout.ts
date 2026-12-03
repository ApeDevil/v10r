/**
 * Constellation: the ontology by connection alone. Records that are linked, directly or through
 * others, form one figure: the largest in the middle, the smaller ones around it, and the records in
 * no relationship set out in taxonomy order on the horizon. Only lines are relationships here;
 * distance between unlinked records means nothing, and the perspective says so.
 *
 * Deterministic: seeded positions and d3-force's fixed random source give one picture per registry.
 */
import {
	forceCollide,
	forceLink,
	forceManyBody,
	forceSimulation,
	forceX,
	forceY,
	type SimulationNodeDatum,
} from 'd3-force';
import { type AtlasGuide, type AtlasLayout, type PlacedRecord, STAGE } from '#lib/ontology/atlas-layout.ts';
import type { AtlasProjection, AtlasRecord, AtlasRelationship } from '#patterns/atlas-projection.ts';
import { arc, reach, round, type StagePoint, shorten } from './layout-geometry.ts';

const CENTRE: StagePoint = [STAGE.width / 2, STAGE.height / 2 - 6];
/** Half-axes of the three zones: the main figure, the minor figures around it, the horizon. */
const CORE = { rx: 400, ry: 250 };
const ORBIT = { rx: 568, ry: 356 };
const HORIZON = { rx: 704, ry: 458 };
const TICKS = 420;
const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));
/** How far apart two linked records settle, by what links them. */
const LINK_LENGTH: Record<AtlasRelationship['type'], number> = {
	composes: 40,
	specializes: 44,
	builds_on: 54,
	references: 76,
};

interface Star extends SimulationNodeDatum {
	id: string;
	x: number;
	y: number;
	anchor: StagePoint;
	pull: number;
	radius: number;
}

interface Box {
	x0: number;
	y0: number;
	x1: number;
	y1: number;
}

/** The area two boxes share. */
const overlap = (a: Box, b: Box): number =>
	Math.max(0, Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0)) * Math.max(0, Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0));

/** The figures: sets of records linked to one another, largest first; ties in registry order. */
function figures(atlas: AtlasProjection): string[][] {
	const parent = new Map(atlas.records.map((record) => [record.id, record.id]));
	const find = (id: string): string => {
		let root = id;
		while (parent.get(root) !== root) root = parent.get(root) as string;
		return root;
	};
	for (const relationship of atlas.relationships) parent.set(find(relationship.from), find(relationship.to));
	const members = new Map<string, string[]>();
	for (const record of atlas.records) {
		if (record.freeStanding) continue;
		const root = find(record.id);
		members.set(root, [...(members.get(root) ?? []), record.id]);
	}
	return [...members.values()].sort((a, b) => b.length - a.length);
}

export function constellationLayout(atlas: AtlasProjection): AtlasLayout {
	const byId = new Map(atlas.records.map((record) => [record.id, record]));
	const groups = figures(atlas);
	const minor = groups.slice(1);
	const stars: Star[] = [];
	groups.forEach((ids, figure) => {
		const turn = minor.length === 0 ? 0 : ((figure - 1) / minor.length) * Math.PI * 2 - Math.PI / 2;
		const anchor: StagePoint =
			figure === 0 ? CENTRE : [CENTRE[0] + ORBIT.rx * Math.cos(turn), CENTRE[1] + ORBIT.ry * Math.sin(turn)];
		ids.forEach((id, index) => {
			// A sunflower seed around the anchor: a spread start that is the same on every run.
			const spread = (figure === 0 ? 22 : 9) * Math.sqrt(index + 0.5);
			stars.push({
				id,
				anchor,
				pull: figure === 0 ? 1 : 3.4,
				radius: reach(byId.get(id) as AtlasRecord),
				x: anchor[0] + spread * Math.cos(index * GOLDEN_ANGLE),
				y: anchor[1] + spread * Math.sin(index * GOLDEN_ANGLE),
			});
		});
	});

	const linked = new Set(stars.map((star) => star.id));
	const links = atlas.relationships
		.filter((relationship) => linked.has(relationship.from) && linked.has(relationship.to))
		.map((relationship) => ({ source: relationship.from, target: relationship.to, type: relationship.type }));
	const simulation = forceSimulation(stars)
		.force(
			'link',
			forceLink<Star, (typeof links)[number]>(links)
				.id((star) => star.id)
				.distance((link) => LINK_LENGTH[link.type])
				.strength(0.55),
		)
		.force('charge', forceManyBody<Star>().strength(-150).distanceMax(240))
		// The stage is wider than tall, so the pull toward an anchor is stronger vertically.
		.force(
			'x',
			forceX<Star>((star) => star.anchor[0]).strength((star) => 0.035 * star.pull),
		)
		.force(
			'y',
			forceY<Star>((star) => star.anchor[1]).strength((star) => 0.085 * star.pull),
		)
		.force('collide', forceCollide<Star>((star) => star.radius + 8).iterations(2))
		.stop();
	for (let tick = 0; tick < TICKS; tick++) simulation.tick();

	// The main figure is fitted into the core, so the minor figures keep their ring.
	const main = new Set(groups[0] ?? []);
	const overflow = Math.max(
		1,
		...stars
			.filter((star) => main.has(star.id))
			.map((star) => Math.hypot((star.x - CENTRE[0]) / CORE.rx, (star.y - CENTRE[1]) / CORE.ry)),
	);
	const centre = new Map<string, StagePoint>();
	for (const star of stars) {
		centre.set(
			star.id,
			main.has(star.id)
				? [CENTRE[0] + (star.x - CENTRE[0]) / overflow, CENTRE[1] + (star.y - CENTRE[1]) / overflow]
				: [star.x, star.y],
		);
	}

	// The horizon: every record in no relationship, in taxonomy order, a small gap between groups.
	const free = atlas.groups.map((group) =>
		atlas.records.filter((record) => record.freeStanding && record.group === group.id),
	);
	const gap = 1.6;
	const total = free.reduce((sum, list) => sum + list.length + (list.length > 0 ? gap : 0), 0);
	let cursor = 0;
	const onHorizon = (position: number): StagePoint => {
		const theta = (position / Math.max(1, total)) * Math.PI * 2 - Math.PI / 2;
		return [CENTRE[0] + HORIZON.rx * Math.cos(theta), CENTRE[1] + HORIZON.ry * Math.sin(theta)];
	};
	for (const list of free) {
		for (const record of list) centre.set(record.id, onHorizon(cursor++));
		if (list.length > 0) cursor += gap;
	}

	const anchorOf = new Map(stars.map((star) => [star.id, star.anchor]));
	const figureOf = new Map(groups.flatMap((ids, figure) => ids.map((id) => [id, figure] as const)));
	const isHub = (record: AtlasRecord) => record.incoming >= 3;
	const scaleOf = (record: AtlasRecord) => (isHub(record) ? 1.12 : 1);

	// Labels are placed one at a time, hubs first: each takes the side of its mark where it covers
	// the fewest marks and earlier labels (right, left, above or below; away from the figure's middle
	// when nothing decides).
	const marks = atlas.records.map((record): Box & { id: string } => {
		const [x, y] = centre.get(record.id) ?? CENTRE;
		const r = reach(record, scaleOf(record));
		return { id: record.id, x0: x - r, y0: y - r, x1: x + r, y1: y + r };
	});
	const taken: Box[] = [];
	const labelOf = new Map<string, PlacedRecord['label']>();
	const order = [...atlas.records].sort(
		(a, b) =>
			Number(isHub(b)) - Number(isHub(a)) || b.incoming - a.incoming || Number(a.freeStanding) - Number(b.freeStanding),
	);
	for (const record of order) {
		const [x, y] = centre.get(record.id) ?? CENTRE;
		const hub = isHub(record);
		const size = hub ? 10.2 : 9;
		const text = shorten(record.title, 30);
		const width = text.length * size * 0.52;
		const height = size * 1.15;
		const r = reach(record, scaleOf(record));
		const outward = x < (anchorOf.get(record.id) ?? CENTRE)[0] ? 'left' : 'right';
		const sides = [
			{
				side: 'right',
				anchor: 'start' as const,
				dx: r + 3,
				dy: 3.2,
				box: { x0: x + r + 3, y0: y - height / 2, x1: x + r + 3 + width, y1: y + height / 2 },
			},
			{
				side: 'left',
				anchor: 'end' as const,
				dx: -(r + 3),
				dy: 3.2,
				box: { x0: x - r - 3 - width, y0: y - height / 2, x1: x - r - 3, y1: y + height / 2 },
			},
			{
				side: 'above',
				anchor: 'middle' as const,
				dx: 0,
				dy: -(r + 4),
				box: { x0: x - width / 2, y0: y - r - 4 - height, x1: x + width / 2, y1: y - r - 4 },
			},
			{
				side: 'below',
				anchor: 'middle' as const,
				dx: 0,
				dy: r + size + 1,
				box: { x0: x - width / 2, y0: y + r + 2, x1: x + width / 2, y1: y + r + 2 + height },
			},
		];
		// A record on the horizon keeps its label pointing out of the ring; only linked records choose.
		const options = record.freeStanding ? sides.filter((option) => option.side === outward) : sides;
		let best = options[0];
		let least = Number.POSITIVE_INFINITY;
		for (const option of options) {
			const preference = option.side === outward ? 0 : option.side === 'above' || option.side === 'below' ? 5 : 2;
			const outside =
				Math.max(0, 8 - option.box.x0) +
				Math.max(0, option.box.x1 - (STAGE.width - 8)) +
				Math.max(0, 8 - option.box.y0);
			const cost =
				preference +
				outside * 4 +
				marks.reduce((sum, mark) => sum + (mark.id === record.id ? 0 : overlap(option.box, mark) * 3), 0) +
				taken.reduce((sum, label) => sum + overlap(option.box, label) * 4, 0);
			if (cost < least) {
				least = cost;
				best = option;
			}
		}
		// Only labels drawn without zooming claim room: the others appear once there is room for them.
		// A hub whose best place still lies across a larger hub's name waits for zoom or for its
		// record to be lit, rather than printing one name over another.
		const crowded = taken.some((label) => overlap(best.box, label) > 0);
		const far = hub && !crowded;
		if (far) taken.push(best.box);
		labelOf.set(record.id, {
			text,
			x: round(best.dx),
			y: round(best.dy),
			anchor: best.anchor,
			rotate: 0,
			size,
			reach: far ? 'far' : record.freeStanding ? 'near' : 'mid',
		});
	}

	const records: Record<string, PlacedRecord> = {};
	for (const record of atlas.records) {
		const [x, y] = centre.get(record.id) ?? CENTRE;
		const figure = figureOf.get(record.id);
		records[record.id] = {
			x: round(x),
			y: round(y),
			scale: scaleOf(record),
			label: labelOf.get(record.id) as PlacedRecord['label'],
			...(figure === undefined ? {} : { figure }),
		};
	}

	const ellipse = (zone: { rx: number; ry: number }) =>
		`M${CENTRE[0] - zone.rx},${CENTRE[1]} a${zone.rx},${zone.ry} 0 1 0 ${zone.rx * 2},0 a${zone.rx},${zone.ry} 0 1 0 ${-zone.rx * 2},0`;
	const freeCount = free.reduce((sum, list) => sum + list.length, 0);
	const guides: AtlasGuide[] = [
		{ shape: 'path', role: 'horizon', d: ellipse(HORIZON) },
		{
			shape: 'text',
			role: 'band-name',
			x: 24,
			y: 30,
			text: `${groups.length} FIGURE${groups.length === 1 ? '' : 'S'} · ${freeCount} ON THE HORIZON`,
		},
		{
			shape: 'text',
			role: 'band-note',
			x: 24,
			y: 45,
			text: 'Only lines are relationships. Distance between unlinked records means nothing.',
		},
		{
			shape: 'text',
			role: 'band-note',
			x: 24,
			y: STAGE.height - 18,
			text: 'The horizon holds the records in no relationship, in taxonomy order.',
		},
	];

	const paths = atlas.relationships.map((relationship) => {
		const from = byId.get(relationship.from) as AtlasRecord;
		const to = byId.get(relationship.to) as AtlasRecord;
		return arc(
			centre.get(from.id) ?? CENTRE,
			centre.get(to.id) ?? CENTRE,
			reach(from, records[from.id].scale),
			reach(to, records[to.id].scale),
			0.1,
			36,
		);
	});

	return { perspective: 'constellation', records, paths, guides };
}
