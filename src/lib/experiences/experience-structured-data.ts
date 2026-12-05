/**
 * schema.org structured data for a state of a parameter experience: the page as a `WebPage`
 * whose main entity is the application, with every parameter as a `PropertyValue` and the result
 * in words. A reader that only fetches the page (a crawler, an assistant reading a link) learns
 * the state without running anything — connection-free, but a reading, never an embedding.
 */
import type { ParameterExperience, ParameterSnapshot } from './parameter-experience.ts';

export function parameterStructuredData(
	contract: ParameterExperience<unknown>,
	snapshot: ParameterSnapshot<unknown>,
	address: string,
	origin: string,
	picture?: string,
) {
	const base = origin.replace(/\/$/, '');
	return {
		'@context': 'https://schema.org',
		'@type': 'WebPage',
		name: contract.title,
		url: address,
		description: contract.summary,
		isPartOf: { '@type': 'WebSite', name: 'Velociraptor', url: base },
		mainEntity: {
			'@type': 'WebApplication',
			name: contract.title,
			applicationCategory: 'ReferenceApplication',
			operatingSystem: 'Any (web browser)',
			isAccessibleForFree: true,
			...(picture ? { image: picture } : {}),
			additionalProperty: snapshot.fields.map((field) => ({
				'@type': 'PropertyValue',
				name: field.label,
				propertyID: field.name,
				value: field.display,
			})),
			abstract: contract.describe(snapshot),
		},
	};
}

/** The data as a `<script>` element's markup, safe to place in a document head. */
export function structuredDataScript(data: unknown): string {
	const body = JSON.stringify(data).replace(/</g, '\\u003c');
	return `<script type="application/ld+json">${body}${'<'}/script>`;
}
