/**
 * The Atlas pace: how much of the ontology the stage introduces at once.
 *
 * A first look at 181 records and their relationships has no place for the eye to land, so the
 * stage starts from a few **landmarks** and lets the reader go deeper at their own pace (research and
 * rationale: `docs/blueprint/ontology-atlas/progressive-introduction.md`). Every record stays drawn;
 * what changes is its **focus tier**, a degree of interest by graph distance from the focus (Furnas):
 *
 * - `sharp`: the focus and, past the first pace, its neighbours: full ink, named.
 * - `previewed`: one step further out, drawn muted before it is reached.
 * - `faint`: everything else, kept as the overview.
 *
 * Client-safe: plain values only.
 */

export const ATLAS_PACES = ['landmarks', 'neighbourhood', 'everything'] as const;
export type AtlasPace = (typeof ATLAS_PACES)[number];

/** Where the reader's pace is kept, per device: a returning reader continues at it. */
export const ATLAS_PACE_KEY = 'atlas-pace';

export function isAtlasPace(value: unknown): value is AtlasPace {
	return typeof value === 'string' && (ATLAS_PACES as readonly string[]).includes(value);
}

export type FocusTier = 'sharp' | 'previewed';

interface Link {
	from: string;
	to: string;
}

/** Graph distance from the focus over the given relationships, either direction, up to `reach` steps. */
function distances(focus: readonly string[], links: readonly Link[], reach: number): Map<string, number> {
	const neighbours = new Map<string, string[]>();
	for (const { from, to } of links) {
		neighbours.set(from, [...(neighbours.get(from) ?? []), to]);
		neighbours.set(to, [...(neighbours.get(to) ?? []), from]);
	}
	const seen = new Map(focus.map((id) => [id, 0]));
	let ring = [...focus];
	for (let step = 1; step <= reach && ring.length > 0; step += 1) {
		const next: string[] = [];
		for (const id of ring)
			for (const neighbour of neighbours.get(id) ?? [])
				if (!seen.has(neighbour)) {
					seen.set(neighbour, step);
					next.push(neighbour);
				}
		ring = next;
	}
	return seen;
}

/**
 * Each record's focus tier; a record absent from the map is faint. `sharpReach` is how many steps
 * from the focus are drawn sharp; the next step is previewed. `also` joins the sharp set as it is
 * (a selection's foundation chain).
 */
export function focusTiers(
	focus: readonly string[],
	links: readonly Link[],
	sharpReach: number,
	also: readonly string[] = [],
): Map<string, FocusTier> {
	const tiers = new Map<string, FocusTier>();
	for (const [id, distance] of distances(focus, links, sharpReach + 1))
		tiers.set(id, distance <= sharpReach ? 'sharp' : 'previewed');
	for (const id of also) tiers.set(id, 'sharp');
	return tiers;
}

/** How many steps from the landmarks each pace draws sharp; `everything` draws no tiers at all. */
export const PACE_REACH: Record<Exclude<AtlasPace, 'everything'>, number> = { landmarks: 0, neighbourhood: 1 };
