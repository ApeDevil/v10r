/**
 * The product classes `/showcases/3d/product-browser` navigates: an illustrative hierarchy
 * transcribed from the reference hierarchy ApeDevil supplied on 2026-12-03. It is not an
 * industry classification, it is incomplete on purpose (no descendants were invented), and
 * several of its terms come from one manufacturer's catalogue vocabulary.
 *
 * A class is not a glyph. Each class names the glyph that depicts it and says how sure that
 * depiction is; two classes may share a glyph, and same-named classes under different parents
 * (`…/split/indoor-unit`, `…/indoor-monobloc/indoor-unit`) stay distinct classes whatever they
 * are drawn as. Which glyph specialises which is the glyph library's business
 * (`heat-pump-glyphs.ts`) and does not have to follow this tree.
 */

/**
 * How well the meaning behind a class is established:
 * - `settled` — a public technical reference supports the depiction;
 * - `provisional` — a plausible reading, drawn so that it claims little; needs confirmation;
 * - `unresolved` — the meaning is unclear, so the class borrows a glyph and says so.
 */
export type DepictionStatus = 'settled' | 'provisional' | 'unresolved';

export interface ProductClass {
	/** The path from the root, kebab-case segments joined by `/`: the class's identity and its URL. */
	id: string;
	label: string;
	glyph: string;
	depiction: DepictionStatus;
	/** What is ambiguous or assumed, for `provisional` and `unresolved` classes. */
	note?: string;
}

const A2W = 'heat-pump/air-to-water';

export const HEAT_PUMP_CLASSES: readonly ProductClass[] = [
	{ id: 'heat-pump', label: 'Heat Pump', glyph: 'heat-pump', depiction: 'settled' },
	{ id: A2W, label: 'Air-to-Water', glyph: 'air-source', depiction: 'settled' },
	{ id: `${A2W}/outdoor-monobloc`, label: 'Outdoor Monobloc', glyph: 'outdoor-monobloc', depiction: 'settled' },
	{
		id: `${A2W}/outdoor-monobloc/outdoor-unit-and-indoor-unit`,
		label: 'Outdoor Unit & Indoor Unit',
		glyph: 'monobloc-with-indoor-unit',
		depiction: 'provisional',
		note: 'Read as a monobloc with a hydraulic indoor unit (no refrigerant indoors). The reference does not say what the indoor unit contains.',
	},
	{
		id: `${A2W}/outdoor-monobloc/outdoor-unit`,
		label: 'Outdoor Unit',
		glyph: 'monobloc-outdoor-unit',
		depiction: 'settled',
	},
	{
		id: `${A2W}/outdoor-monobloc/indoor-unit`,
		label: 'Indoor Unit',
		glyph: 'hydraulic-indoor-unit',
		depiction: 'provisional',
		note: 'Working reading (ApeDevil, 2026-12-03): a hydraulic indoor module without a refrigerant circuit of its own. Not independently established.',
	},
	{
		id: `${A2W}/outdoor-monobloc/appliance-interface`,
		label: 'Appliance Interface',
		glyph: 'appliance-interface',
		depiction: 'provisional',
		note: 'Working reading (ApeDevil, 2026-12-03): a generic control or communication interface. One manufacturer uses the name for a wall-mounted control component; nothing more specific is claimed.',
	},
	{ id: `${A2W}/split`, label: 'Split', glyph: 'split-system', depiction: 'settled' },
	{
		id: `${A2W}/split/indoor-unit-and-outdoor-unit`,
		label: 'Indoor Unit & Outdoor Unit',
		glyph: 'split-system',
		depiction: 'provisional',
		note: 'Working reading (ApeDevil, 2026-12-03): the combined system or product package of both units. Drawn as the split system itself.',
	},
	{ id: `${A2W}/split/indoor-unit`, label: 'Indoor Unit', glyph: 'split-indoor-unit', depiction: 'settled' },
	{ id: `${A2W}/split/outdoor-unit`, label: 'Outdoor Unit', glyph: 'split-outdoor-unit', depiction: 'settled' },
	{ id: `${A2W}/indoor-monobloc`, label: 'Indoor Monobloc', glyph: 'indoor-monobloc', depiction: 'settled' },
	{
		id: `${A2W}/indoor-monobloc/indoor-unit-and-outdoor-unit`,
		label: 'Indoor Unit & Outdoor Unit',
		glyph: 'indoor-monobloc',
		depiction: 'unresolved',
		note: 'A monobloc keeps its refrigerant circuit in one housing, so what the outdoor unit of an indoor monobloc is remains unclear. Drawn as its parent.',
	},
	{
		id: `${A2W}/indoor-monobloc/indoor-unit`,
		label: 'Indoor Unit',
		glyph: 'indoor-monobloc-unit',
		depiction: 'provisional',
		note: 'Read as the monobloc itself, with its air ducts.',
	},
	{
		id: `${A2W}/indoor-monobloc/outdoor-unit`,
		label: 'Outdoor Unit',
		glyph: 'indoor-monobloc',
		depiction: 'unresolved',
		note: 'Unclear what stands outdoors when the monobloc is indoors (an air terminal, a separate evaporator?). Drawn as its parent.',
	},
	{
		id: `${A2W}/indoor-installation`,
		label: 'Indoor Installation',
		glyph: 'indoor-installation',
		depiction: 'provisional',
		note: 'Working reading (ApeDevil, 2026-12-03): a general indoor installation, asserting no refrigerant architecture. Drawn as a generic heat pump standing indoors.',
	},
	{ id: 'heat-pump/brine-to-water', label: 'Brine-to-Water', glyph: 'ground-source', depiction: 'settled' },
	{ id: 'heat-pump/water-to-water', label: 'Water-to-Water', glyph: 'groundwater-source', depiction: 'settled' },
	{
		id: 'heat-pump/flexible-heat-source',
		label: 'Flexible Heat Source',
		glyph: 'flexible-source',
		depiction: 'provisional',
		note: 'Working reading (ApeDevil, 2026-12-03): a heat pump supporting alternative source configurations. Drawn with an open source connection and no source.',
	},
];

export const parentClassId = (id: string): string | undefined =>
	id.includes('/') ? id.slice(0, id.lastIndexOf('/')) : undefined;

export const childClasses = (classes: readonly ProductClass[], id: string): ProductClass[] =>
	classes.filter((productClass) => parentClassId(productClass.id) === id);
