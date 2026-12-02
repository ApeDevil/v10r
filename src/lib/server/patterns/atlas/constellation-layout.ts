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
	const records: Record<string, PlacedRecord> = {};
	for (const record of atlas.records) {
		const [x, y] = centre.get(record.id) ?? CENTRE;
		// A label points away from the middle of its figure (or of the stage, on the horizon).
		const from = anchorOf.get(record.id) ?? CENTRE;
		const left = x < from[0];
		const hub = record.incoming >= 3;
		records[record.id] = {
			x: round(x),
			y: round(y),
			scale: hub ? 1.12 : 1,
			label: {
				text: shorten(record.title, 30),
				x: left ? -(reach(record) + 3) : reach(record) + 3,
				y: 3.2,
				anchor: left ? 'end' : 'start',
				rotate: 0,
				size: hub ? 10.2 : 9,
				reach: hub ? 'far' : record.freeStanding ? 'near' : 'mid',
			},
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
