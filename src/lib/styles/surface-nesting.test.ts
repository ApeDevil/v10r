import type { Component, Snippet } from 'svelte';
import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import Surface from '#lib/components/layout/Surface.svelte';

type ServerComponent = (renderer: object, props: { children?: Snippet }) => void;

const surface = Surface as unknown as ServerComponent;

const nested =
	(depth: number): ServerComponent =>
	(renderer) =>
		surface(renderer, {
			children: (depth > 1 ? (inner: object) => nested(depth - 1)(inner, {}) : () => undefined) as unknown as Snippet,
		});

const rungs = (component: ServerComponent) =>
	[...render(component as unknown as Component).body.matchAll(/data-elevation="(\d)"/g)].map((match) => match[1]);

describe('nested surfaces', () => {
	it('each stands one rung above the surface that holds it, up to the ceiling', () => {
		expect(rungs(nested(6))).toEqual(['1', '2', '3', '4', '4', '4']);
	});

	it('siblings share a rung', () => {
		const pair: ServerComponent = (renderer) => {
			nested(2)(renderer, {});
			nested(2)(renderer, {});
		};
		expect(rungs(pair)).toEqual(['1', '2', '1', '2']);
	});
});
