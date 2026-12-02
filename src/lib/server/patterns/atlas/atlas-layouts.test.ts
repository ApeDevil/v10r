/**
 * The stage layouts against the projection they draw: every record placed once and inside the stage,
 * one path per relationship in the projection's order, and each perspective's own promise (Strata:
 * what a record needs lies below it; Wheel: taxonomy order around one ring; Constellation: one
 * picture per registry, the free-standing records on the horizon, no mark on another).
 */
import { describe, expect, it } from 'vitest';
import { type AtlasLayout, recordRadius, STAGE, STAGE_PERSPECTIVES } from '#lib/ontology/atlas-layout.ts';
import { atlasOf } from '#patterns/atlas-projection.ts';
import { graphOf } from '#patterns/pattern-graph.ts';
import { REGISTRY } from '../registry';
import { atlasLayout } from './atlas-layouts';
import { constellationLayout } from './constellation-layout';

const atlas = atlasOf(graphOf(REGISTRY));
const layouts = STAGE_PERSPECTIVES.map((perspective) => atlasLayout(atlas, perspective));
const at = (layout: AtlasLayout, id: string) => layout.records[id];

describe.each(layouts.map((layout) => [layout.perspective, layout] as const))('%s', (perspective, layout) => {
	it('places every record of the projection exactly once, inside the stage', () => {
		expect(Object.keys(layout.records).sort()).toEqual(atlas.records.map((record) => record.id).sort());
		for (const record of atlas.records) {
			const placed = at(layout, record.id);
			expect(Number.isFinite(placed.x) && Number.isFinite(placed.y), record.id).toBe(true);
			expect(placed.x, record.id).toBeGreaterThan(0);
			expect(placed.x, record.id).toBeLessThan(STAGE.width);
			expect(placed.y, record.id).toBeGreaterThan(0);
			expect(placed.y, record.id).toBeLessThan(STAGE.height);
			expect(placed.label.text.length).toBeGreaterThan(0);
		}
	});

	it('gives no two records the same place', () => {
		const places = atlas.records.map((record) => `${at(layout, record.id).x}|${at(layout, record.id).y}`);
		expect(new Set(places).size).toBe(places.length);
	});

	it('draws one path per relationship, in order, from the holder to the target', () => {
		expect(layout.paths).toHaveLength(atlas.relationships.length);
		layout.paths.forEach((d, index) => {
			const relationship = atlas.relationships[index];
			expect(d, `${relationship.from} → ${relationship.to}`).toMatch(/^M-?[\d.]+,-?[\d.]+ [CQ]/);
			expect(d).not.toMatch(/NaN|undefined|Infinity/);
			const numbers = d.match(/-?[\d.]+/g)?.map(Number) ?? [];
			const start = [numbers[0], numbers[1]];
			const end = numbers.slice(-2);
			const from = at(layout, relationship.from);
			const to = at(layout, relationship.to);
			// A path starts nearer its holder and ends nearer its target than the other way round.
			const near = (point: number[], record: { x: number; y: number }) =>
				Math.hypot(point[0] - record.x, point[1] - record.y);
			expect(near(start, from), `${perspective}: start of ${relationship.from} → ${relationship.to}`).toBeLessThan(
				near(start, to),
			);
			expect(near(end, to), `${perspective}: end of ${relationship.from} → ${relationship.to}`).toBeLessThan(
				near(end, from),
			);
		});
	});

	it('keeps the same layout object for the same projection', () => {
		expect(atlasLayout(atlas, layout.perspective)).toBe(layout);
	});
});

describe('strata', () => {
	const layout = atlasLayout(atlas, 'strata');

	it('puts what a record builds on, composes or specializes below it', () => {
		for (const relationship of atlas.relationships) {
			if (relationship.type === 'references') continue;
			expect(at(layout, relationship.from).y, `${relationship.from} → ${relationship.to}`).toBeLessThan(
				at(layout, relationship.to).y,
			);
		}
	});

	it('lays the free-standing records under every record in a relationship', () => {
		const lowestLinked = Math.max(
			...atlas.records.filter((record) => !record.freeStanding).map((record) => at(layout, record.id).y),
		);
		for (const record of atlas.records.filter((entry) => entry.freeStanding))
			expect(at(layout, record.id).y, record.id).toBeGreaterThan(lowestLinked);
	});

	it('keeps each category in its own column, in taxonomy order', () => {
		const span = (category: string) => {
			const xs = atlas.records.filter((record) => record.category === category).map((r) => at(layout, r.id).x);
			return [Math.min(...xs), Math.max(...xs)];
		};
		const categories = atlas.groups.flatMap((group) => group.categories.map((category) => category.id));
		for (let index = 1; index < categories.length; index++)
			expect(span(categories[index])[0], categories[index]).toBeGreaterThan(span(categories[index - 1])[1]);
	});
});

describe('wheel', () => {
	const layout = atlasLayout(atlas, 'wheel');
	// The ring's centre is read off the drawing (the point equidistant from three records far apart
	// on it), so the test holds wherever the stage sets the wheel.
	const centre = (() => {
		const third = Math.floor(atlas.records.length / 3);
		const [a, b, c] = [0, third, third * 2].map((index) => at(layout, atlas.records[index].id));
		const d = 2 * (a.x * (b.y - c.y) + b.x * (c.y - a.y) + c.x * (a.y - b.y));
		const square = (p: { x: number; y: number }) => p.x * p.x + p.y * p.y;
		return [
			(square(a) * (b.y - c.y) + square(b) * (c.y - a.y) + square(c) * (a.y - b.y)) / d,
			(square(a) * (c.x - b.x) + square(b) * (a.x - c.x) + square(c) * (b.x - a.x)) / d,
		];
	})();
	const polar = (id: string) => {
		const { x, y } = at(layout, id);
		const turn = Math.atan2(y - centre[1], x - centre[0]) + Math.PI / 2;
		return { radius: Math.hypot(x - centre[0], y - centre[1]), turn: (turn + Math.PI * 2) % (Math.PI * 2) };
	};

	it('sets every record on one ring, in taxonomy order', () => {
		const order = atlas.groups.flatMap((group) =>
			group.categories.flatMap((category) => atlas.records.filter((record) => record.category === category.id)),
		);
		const first = polar(order[0].id).radius;
		let previous = -1;
		for (const record of order) {
			const { radius, turn } = polar(record.id);
			expect(radius, record.id).toBeCloseTo(first, 0);
			expect(turn, record.id).toBeGreaterThan(previous);
			previous = turn;
		}
	});
});

describe('constellation', () => {
	const layout = atlasLayout(atlas, 'constellation');

	it('is the same picture on every computation', () => {
		expect(constellationLayout(atlas)).toEqual(layout);
	});

	it('never sets one mark on another', () => {
		for (let a = 0; a < atlas.records.length; a++) {
			for (let b = a + 1; b < atlas.records.length; b++) {
				const [first, second] = [atlas.records[a], atlas.records[b]];
				const distance = Math.hypot(
					at(layout, first.id).x - at(layout, second.id).x,
					at(layout, first.id).y - at(layout, second.id).y,
				);
				expect(distance, `${first.id} / ${second.id}`).toBeGreaterThan(
					recordRadius(first.incoming) + recordRadius(second.incoming),
				);
			}
		}
	});

	it('never prints one always-shown name across another', () => {
		const names = atlas.records.flatMap((record) => {
			const placed = at(layout, record.id);
			if (placed.label.reach !== 'far') return [];
			const width = placed.label.text.length * placed.label.size * 0.52;
			const left =
				placed.x +
				placed.label.x -
				(placed.label.anchor === 'end' ? width : placed.label.anchor === 'middle' ? width / 2 : 0);
			const top = placed.y + placed.label.y - placed.label.size;
			return [{ id: record.id, left, right: left + width, top, bottom: top + placed.label.size }];
		});
		expect(names.length).toBeGreaterThan(5);
		for (let a = 0; a < names.length; a++) {
			for (let b = a + 1; b < names.length; b++) {
				const [first, second] = [names[a], names[b]];
				const apart =
					first.right <= second.left ||
					second.right <= first.left ||
					first.bottom <= second.top ||
					second.bottom <= first.top;
				expect(apart, `${first.id} / ${second.id}`).toBe(true);
			}
		}
	});

	it('sets the free-standing records on the horizon, outside every linked record', () => {
		const centre = [STAGE.width / 2, STAGE.height / 2 - 6];
		const reach = (id: string) =>
			Math.hypot((at(layout, id).x - centre[0]) / 704, (at(layout, id).y - centre[1]) / 458);
		for (const record of atlas.records) {
			if (record.freeStanding) expect(reach(record.id), record.id).toBeCloseTo(1, 1);
			else expect(reach(record.id), record.id).toBeLessThan(0.97);
		}
	});
});

describe('strata', () => {
	const layout = atlasLayout(atlas, 'strata');

	it('never sets two axis labels on top of one another', () => {
		const names = layout.guides.filter((guide) => guide.shape === 'text' && guide.role === 'group');
		const rows = new Map<number, { x: number; width: number }[]>();
		for (const name of names) {
			if (name.shape !== 'text') continue;
			const width = name.text.length * 8.9;
			rows.set(name.y, [...(rows.get(name.y) ?? []), { x: name.x - width / 2, width }]);
		}
		expect(names.length).toBe(atlas.groups.filter((group) => group.categories.length > 0).length);
		for (const row of rows.values()) {
			const sorted = row.toSorted((a, b) => a.x - b.x);
			for (let i = 1; i < sorted.length; i++) {
				expect(sorted[i].x).toBeGreaterThanOrEqual(sorted[i - 1].x + sorted[i - 1].width);
			}
		}
	});
});
