import { describe, expect, test } from 'vitest';
import { HEATING_COMPOSITION, HEATING_STANDARDS } from '#lib/showcases/3d/compose/heating.ts';
import { SHELVING_COMPOSITION, SHELVING_STANDARDS } from '#lib/showcases/3d/compose/shelving.ts';
import type { ProductComposition, Vec3 } from '../schemas/product-composition';
import { conduitPolyline } from './conduit';
import {
	addOccurrence,
	connect,
	disconnect,
	insertWaypoint,
	moveOccurrence,
	type OperationResult,
	removeOccurrence,
	removeWaypoint,
	rotateOccurrence,
	setConduitWaypoints,
} from './operations';
import { resolveComposition, resolvePort } from './resolve';
import { parseComposition, stringifyComposition } from './serialize';
import { createPortStandardRegistry, type PortStandardRegistry } from './standards';
import { validateComposition } from './validate';

const FIXTURES = [
	['heating', HEATING_COMPOSITION, createPortStandardRegistry(HEATING_STANDARDS)],
	['shelving', SHELVING_COMPOSITION, createPortStandardRegistry(SHELVING_STANDARDS)],
] as const;
const EDITS = 120;

function sequence(seed: number) {
	let value = seed;
	return () => {
		value = (value * 48271) % 2147483647;
		return value / 2147483647;
	};
}

function randomEdit(document: ProductComposition, registry: PortStandardRegistry, random: () => number) {
	const pick = <T>(items: readonly T[], fallback: T): T =>
		random() < 0.05 ? fallback : (items[Math.floor(random() * items.length)] ?? fallback);
	const point = (): Vec3 => [random() * 4 - 2, random() * 4 - 2, random() < 0.03 ? Number.NaN : random() * 4 - 2];
	const occurrence = pick(
		document.occurrences.map(({ id }) => id),
		'nowhere',
	);
	const coupling = pick(
		document.couplings.map(({ id }) => id),
		'nothing',
	);
	const conduit = pick(
		document.conduits.map(({ id }) => id),
		'nothing',
	);
	const ports = resolveComposition(document).ports.flatMap(({ ref }) => ref ?? []);
	const nowhere = { occurrence: 'nowhere', port: 'none' };
	const edits: Array<() => OperationResult> = [
		() => moveOccurrence(document, registry, occurrence, { position: point(), rotation: [0, 0, 0, 1] }),
		() => rotateOccurrence(document, registry, occurrence, point(), random() * 7),
		() => connect(document, registry, { a: pick(ports, nowhere), b: pick(ports, nowhere), mode: 'mated' }),
		() => connect(document, registry, { a: pick(ports, nowhere), b: pick(ports, nowhere), mode: 'conduit' }),
		() => disconnect(document, coupling),
		() => setConduitWaypoints(document, coupling, [point(), point()]),
		() => insertWaypoint(document, conduit, Math.floor(random() * 4) - 1, point()),
		() => removeWaypoint(document, conduit, Math.floor(random() * 4) - 1),
		() =>
			addOccurrence(document, {
				definition: pick(
					document.definitions.map(({ id }) => id),
					'unknown',
				),
				placement: { position: point(), rotation: [0, 0, 0, 1] },
			}),
		() => (random() < 0.3 ? removeOccurrence(document, occurrence) : disconnect(document, coupling)),
	];
	return edits[Math.floor(random() * edits.length)]();
}

function replay(
	start: ProductComposition,
	registry: PortStandardRegistry,
	seed: number,
	seen?: (before: ProductComposition, result: OperationResult) => void,
) {
	const random = sequence(seed);
	let document = start;
	for (let edit = 0; edit < EDITS; edit++) {
		const result = randomEdit(document, registry, random);
		seen?.(document, result);
		document = result.composition;
	}
	return document;
}

describe.each(FIXTURES)('any sequence of edits to the %s fixture', (_name, start, registry) => {
	test.each([11, 42])('never throws, never breaks a rule and replays to the same bytes (seed %i)', (seed) => {
		const untouched = stringifyComposition(start);
		let refused = 0;
		const end = replay(start, registry, seed, (before, result) => {
			if (result.diagnostics.length > 0) {
				refused++;
				expect(result.composition).toBe(before);
				return;
			}
			const text = stringifyComposition(result.composition);
			const reopened = parseComposition(JSON.parse(text));
			expect(reopened.ok && stringifyComposition(reopened.composition)).toBe(text);
			expect(validateComposition(result.composition, registry).filter(({ severity }) => severity === 'error')).toEqual(
				[],
			);
			for (const conduit of result.composition.conduits) {
				const link = result.composition.couplings.find(({ id }) => id === conduit.coupling);
				const path = conduitPolyline(result.composition, conduit.coupling)?.points;
				expect(path?.[0]).toEqual(link && resolvePort(result.composition, link.a)?.frame.position);
				expect(path?.at(-1)).toEqual(link && resolvePort(result.composition, link.b)?.frame.position);
			}
		});
		expect(refused).toBeGreaterThan(0);
		expect(refused).toBeLessThan(EDITS);
		expect(stringifyComposition(replay(start, registry, seed))).toBe(stringifyComposition(end));
		expect(stringifyComposition(start)).toBe(untouched);
	});
});
