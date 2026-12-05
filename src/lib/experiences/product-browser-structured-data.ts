/**
 * schema.org structured data for one product-browser state: the page as a `WebPage` with its
 * breadcrumb (the hierarchy above the class) and the kinds on show as an `ItemList`. It is how a
 * crawler or an AI assistant that only reads the page learns the state without running it —
 * connection-free, but a reading, never an embedding. The pictures are the static publication's
 * PNGs (`product-browser-publication.ts`): the page's stage as its primary image, each kind's
 * own glyph on its list entry.
 */
import type { ProductBrowserSnapshot } from './product-browser-experience.ts';
import { publicationPaths } from './product-browser-publication-paths.ts';

export function productBrowserStructuredData(
	snapshot: ProductBrowserSnapshot,
	origin: string,
	href: (path: string) => string,
) {
	const base = origin.replace(/\/$/, '');
	const url = (path: string) => `${base}${href(path)}`;
	const name = snapshot.current ? `${snapshot.current.label} — 3D Product Browser` : '3D Product Browser — heat pumps';
	const files = publicationPaths(snapshot.current?.id ?? '');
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
		primaryImageOfPage: {
			'@type': 'ImageObject',
			contentUrl: `${base}${files.stagePicture}`,
			encodingFormat: 'image/png',
			caption: name,
		},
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
				image: `${base}${publicationPaths(entry.id).glyphPicture}`,
				...(entry.note ? { description: entry.note } : {}),
			})),
		},
	};
}
