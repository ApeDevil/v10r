/**
 * schema.org structured data for one product-browser state: the page as a `WebPage` with its
 * breadcrumb (the hierarchy above the class) and the kinds on show as an `ItemList`. It is how a
 * crawler or an AI assistant that only reads the page learns the state without running it —
 * connection-free, but a reading, never an embedding.
 */
import type { ProductBrowserSnapshot } from './product-browser-experience.ts';

export function productBrowserStructuredData(
	snapshot: ProductBrowserSnapshot,
	origin: string,
	href: (path: string) => string,
) {
	const base = origin.replace(/\/$/, '');
	const url = (path: string) => `${base}${href(path)}`;
	const name = snapshot.current ? `${snapshot.current.label} — 3D Product Browser` : '3D Product Browser — heat pumps';
	const chain = snapshot.current
		? [...snapshot.trail.filter((entry) => entry.id !== snapshot.current?.id), snapshot.current]
		: [];
	return {
		'@context': 'https://schema.org',
		'@type': 'WebPage',
		name,
		url: url(snapshot.path),
		description: snapshot.caveat,
		isPartOf: { '@type': 'WebSite', name: 'Velociraptor', url: base },
		...(chain.length > 0
			? {
					breadcrumb: {
						'@type': 'BreadcrumbList',
						itemListElement: chain.map((entry, index) => ({
							'@type': 'ListItem',
							position: index + 1,
							name: entry.label,
							item: url(entry.path),
						})),
					},
				}
			: {}),
		mainEntity: {
			'@type': 'ItemList',
			name: snapshot.unfolded
				? `Kinds of ${snapshot.current?.label}`
				: snapshot.current
					? snapshot.current.label
					: 'Product classes',
			numberOfItems: snapshot.shown.length,
			itemListElement: snapshot.shown.map((entry, index) => ({
				'@type': 'ListItem',
				position: index + 1,
				name: entry.label,
				url: url(entry.path),
				...(entry.note ? { description: entry.note } : {}),
			})),
		},
	};
}

/** The data as a `<script>` element's markup, safe to place in a document head. */
export function structuredDataScript(data: unknown): string {
	const body = JSON.stringify(data).replace(/</g, '\\u003c');
	return `<script type="application/ld+json">${body}${'<'}/script>`;
}
