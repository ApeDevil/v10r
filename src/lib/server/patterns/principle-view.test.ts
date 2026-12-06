import { describe, expect, it } from 'vitest';
import { principleView } from './principle-view';

describe('principleView', () => {
	it('lays out a principle with its referenced records and documents', () => {
		const view = principleView('cost-efficient-design', () => true);
		expect(view?.title).toBe('Cost-Efficient Design');
		expect(view?.references.map((record) => record.id)).toContain('static-delivery');
		for (const record of view?.references ?? []) expect(record.why.length).toBeGreaterThan(0);
		expect(view?.docs[0]).toMatchObject({
			path: 'docs/foundation/cost-efficient-design.md',
			href: '/docs/foundation/cost-efficient-design',
		});
	});

	it('links no document that is not published', () => {
		expect(principleView('cost-efficient-design', () => false)?.docs.every((doc) => doc.href === null)).toBe(true);
	});

	it('is null for a record that is not a principle', () => {
		expect(principleView('static-delivery', () => true)).toBeNull();
		expect(principleView('no-such-record', () => true)).toBeNull();
	});
});
