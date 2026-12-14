/**
 * Strata: the taxonomy across (one column per category, bracketed by group), foundation depth
 * upward. Everything a record needs lies below it, so direction is read from position. Records in no
 * relationship lie in their own band under the bedrock.
 */
import { type AtlasGuide, type AtlasLayout, type PlacedRecord, STAGE } from '#lib/ontology/atlas-layout.ts';
import type { AtlasProjection, AtlasRecord } from '#patterns/atlas-projection.ts';
import { reach, round, type StagePoint, shorten } from './layout-geometry.ts';

const PITCH = 23;
const LEFT = 150;
const RIGHT = 64;
const TOP = 34;
/** Room under the bands for the taxonomy axis: slanted category names, then the group brackets. */
const AXIS = 206;
const BOTTOM = STAGE.height - AXIS;
/** Width of one character of the axis's monospace capitals, with their tracking. */
const CATEGORY_CHARACTER = 5.9;
const GROUP_CHARACTER = 8.9;
const SLANT = (48 * Math.PI) / 180;
const ROMAN = ['', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'];
/** The band of records in no relationship, below depth 0. */
const FREE = -1;

const bandOf = (record: AtlasRecord) => (record.freeStanding ? FREE : record.depth);

export function strataLayout(atlas: AtlasProjection): AtlasLayout {
	const bands = [FREE, ...Array.from({ length: atlas.maxDepth + 1 }, (_, depth) => depth)];
	const categories = atlas.groups.flatMap((group) => group.categories);
	const cell = new Map<string, AtlasRecord[]>();
	for (const record of atlas.records) {
		const key = `${record.category}|${bandOf(record)}`;
		cell.set(key, [...(cell.get(key) ?? []), record]);
	}
	const inCell = (category: string, band: number) => cell.get(`${category}|${band}`) ?? [];

	// A column is as wide as its fullest band needs, between two and six marks.
	const slots = new Map(
		categories.map((category) => {
			const fullest = Math.max(...bands.map((band) => inCell(category.id, band).length));
			return [category.id, Math.max(2, Math.min(6, Math.ceil(fullest / 2.6)))];
		}),
	);
	const categoryGap = 9;
	const groupGap = 20;
	const natural = atlas.groups.reduce(
		(sum, group) =>
			sum + groupGap + group.categories.reduce((inner, c) => inner + (slots.get(c.id) ?? 2) * PITCH + categoryGap, 0),
		0,
	);
	const sx = (STAGE.width - LEFT - RIGHT) / natural;
	const column = new Map<string, { x: number; width: number }>();
	const bracket = new Map<string, { x: number; width: number }>();
	let x = LEFT;
	for (const group of atlas.groups) {
		const start = x;
		for (const category of group.categories) {
			const width = (slots.get(category.id) ?? 2) * PITCH * sx;
			column.set(category.id, { x, width });
			x += width + categoryGap * sx;
		}
		bracket.set(group.id, { x: start, width: x - categoryGap * sx - start });
		x += groupGap * sx;
	}

	const rows = new Map(
		bands.map((band) => [
			band,
			Math.max(1, ...categories.map((c) => Math.ceil(inCell(c.id, band).length / (slots.get(c.id) ?? 2)))),
		]),
	);
	const pad = 30;
	const naturalHeight = bands.reduce((sum, band) => sum + (rows.get(band) ?? 1) * PITCH + pad, 0);
	const sy = Math.min(1.5, (BOTTOM - TOP) / naturalHeight);
	const bandBox = new Map<number, { y: number; height: number }>();
	let y = BOTTOM;
	for (const band of bands) {
		const height = ((rows.get(band) ?? 1) * PITCH + pad) * sy;
		bandBox.set(band, { y: y - height, height });
		y -= height;
	}

	const records: Record<string, PlacedRecord> = {};
	const centre = new Map<string, StagePoint>();
	for (const category of categories) {
		const { x: columnX, width } = column.get(category.id) ?? { x: 0, width: 0 };
		const perRow = slots.get(category.id) ?? 2;
		for (const band of bands) {
			const list = inCell(category.id, band);
			const box = bandBox.get(band) ?? { y: 0, height: 0 };
			const rowCount = Math.ceil(list.length / perRow);
			list.forEach((record, index) => {
				const row = Math.floor(index / perRow);
				const position = index % perRow;
				const inRow = Math.min(perRow, list.length - row * perRow);
				const px = columnX + width / 2 + (position - (inRow - 1) / 2) * PITCH * sx * 0.98;
				const py = box.y + box.height - (pad / 2) * sy - (row + 0.5) * ((box.height - pad * sy) / rowCount);
				const title = shorten(record.title, 30);
				// A name set to the left of its mark stays out of the band names' gutter.
				const left =
					inRow > 1 && position < inRow / 2 - 0.01 && px - reach(record) - 3 - title.length * 5.2 > LEFT + 12;
				centre.set(record.id, [px, py]);
				records[record.id] = {
					x: round(px),
					y: round(py),
					scale: 1,
					label: {
						text: title,
						x: left ? -(reach(record) + 3) : reach(record) + 3,
						y: 3.2,
						anchor: left ? 'end' : 'start',
						rotate: 0,
						size: 9.6,
						reach: record.depth >= 3 ? 'far' : record.incoming >= 4 || record.depth === 2 ? 'mid' : 'near',
					},
				};
			});
		}
	}

	const guides: AtlasGuide[] = [];
	for (const band of bands) {
		const box = bandBox.get(band) ?? { y: 0, height: 0 };
		const texture = band === FREE ? 'band-hatch' : band % 2 === 0 ? 'band-stipple' : null;
		if (texture)
			guides.push({
				shape: 'rect',
				role: texture,
				x: LEFT - 14,
				y: round(box.y),
				width: STAGE.width - LEFT - RIGHT + 28,
				height: round(box.height),
			});
		const floor = round(box.y + box.height);
		guides.push({ shape: 'line', role: 'band-floor', x1: 20, y1: floor, x2: STAGE.width - RIGHT + 14, y2: floor });
		const count = atlas.records.filter((record) => bandOf(record) === band).length;
		const name = band === FREE ? 'FREE-STANDING' : band === 0 ? 'BEDROCK' : `STRATUM ${ROMAN[band] ?? band}`;
		const note =
			band === FREE
				? `${count} in no relationship`
				: band === 0
					? `${count} rest on nothing`
					: `${count} record${count === 1 ? '' : 's'}`;
		const middle = box.y + box.height / 2;
		guides.push({ shape: 'text', role: 'band-name', x: 24, y: round(middle - 1), text: name });
		guides.push({ shape: 'text', role: 'band-note', x: 24, y: round(middle + 12), text: note });
		// The same band named at the right edge, so a reader far across the stage keeps the layer.
		guides.push({
			shape: 'text',
			role: 'band-tick',
			x: STAGE.width - 22,
			y: round(middle + 4),
			text: band === FREE ? '·' : band === 0 ? '0' : (ROMAN[band] ?? String(band)),
			anchor: 'end',
		});
	}
	// The axis: each category named on a slant under its column, cut to the room the slant has.
	const slantRoom = (AXIS - 64) / Math.sin(SLANT);
	for (const category of categories) {
		const { x: columnX, width } = column.get(category.id) ?? { x: 0, width: 0 };
		const middle = round(columnX + width / 2);
		guides.push({ shape: 'line', role: 'column-rule', x1: middle, y1: TOP, x2: middle, y2: BOTTOM + 6 });
		guides.push({
			shape: 'text',
			role: 'category',
			x: middle + 4,
			y: BOTTOM + 14,
			text: shorten(category.title, slantRoom / CATEGORY_CHARACTER),
			anchor: 'end',
			rotate: -48,
		});
	}
	// Group brackets under the category names. A name wider than its bracket drops to a second line
	// when it would run into its neighbour's.
	const base = STAGE.height - 44;
	let lastEnd = Number.NEGATIVE_INFINITY;
	let lastLow = false;
	for (const group of atlas.groups) {
		const { x: groupX, width } = bracket.get(group.id) ?? { x: 0, width: 0 };
		const title = group.title.toUpperCase();
		const half = (title.length * GROUP_CHARACTER) / 2;
		const middle = groupX + width / 2;
		const low: boolean = middle - half < lastEnd + 12 && !lastLow;
		lastEnd = middle + half;
		lastLow = low;
		guides.push({
			shape: 'path',
			role: 'bracket',
			d: `M${round(groupX)},${base - 8} V${base} H${round(groupX + width)} V${base - 8}`,
		});
		if (low)
			guides.push({
				shape: 'line',
				role: 'column-rule',
				x1: round(middle),
				y1: base,
				x2: round(middle),
				y2: base + 19,
			});
		guides.push({
			shape: 'text',
			role: 'group',
			x: round(middle),
			y: base + (low ? 31 : 16),
			text: title,
			anchor: 'middle',
		});
	}

	const byId = new Map(atlas.records.map((record) => [record.id, record]));
	const paths = atlas.relationships.map((relationship) => {
		const a = centre.get(relationship.from) ?? [0, 0];
		const b = centre.get(relationship.to) ?? [0, 0];
		const ra = reach(byId.get(relationship.from) as AtlasRecord);
		const rb = reach(byId.get(relationship.to) as AtlasRecord);
		const dy = b[1] - a[1];
		if (Math.abs(dy) < 8) {
			// Same band (a reference): an arch over the row.
			const lift = Math.min(60, Math.abs(b[0] - a[0]) * 0.3) + 14;
			const side = Math.sign(b[0] - a[0]) || 1;
			const inset = Math.abs(b[0] - a[0]) / 4;
			return `M${round(a[0] + side * Math.min(ra * 0.6, inset))},${round(a[1] - ra * 0.8)} Q${round((a[0] + b[0]) / 2)},${round(a[1] - lift)} ${round(b[0] - side * Math.min(rb * 0.6, inset))},${round(b[1] - rb * 0.8)}`;
		}
		const down = Math.sign(dy);
		const third = Math.abs(dy) / 3;
		const y1 = a[1] + down * Math.min(ra, third);
		const y2 = b[1] - down * Math.min(rb, third);
		const span = y2 - y1;
		return `M${round(a[0])},${round(y1)} C${round(a[0])},${round(y1 + span * 0.55)} ${round(b[0])},${round(y2 - span * 0.55)} ${round(b[0])},${round(y2)}`;
	});

	return { perspective: 'strata', records, paths, guides };
}
