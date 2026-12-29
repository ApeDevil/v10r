import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AgeLevel } from '#lib/tribe/age.ts';

const proof = vi.hoisted(() => ({ provenAgeLevel: vi.fn<(personId: string) => Promise<AgeLevel | null>>() }));
vi.mock('./connected-age-proof.ts', () => ({ connectedAgeProof: proof }));

const { AgeRestrictedError, requireAgeAdmission, withoutAgeRestricted } = await import('./index.ts');

beforeEach(() => {
	vi.spyOn(console, 'error').mockImplementation(() => {});
	proof.provenAgeLevel.mockReset().mockResolvedValue(null);
});

interface Product {
	name: string;
	ageLevel: AgeLevel;
}

const TEA: Product = { name: 'Green tea', ageLevel: 0 };
const GIN: Product = { name: 'Juniper gin', ageLevel: 18 };

async function productPage(product: Product, viewerId: string | null) {
	await requireAgeAdmission(product.ageLevel, viewerId);
	return product;
}

async function productApi(product: Product, viewerId: string | null): Promise<Response> {
	try {
		return Response.json(await productPage(product, viewerId));
	} catch (error) {
		if (!(error instanceof AgeRestrictedError)) throw error;
		return Response.json({ code: error.kind, message: error.message }, { status: error.toStatus() });
	}
}

const search = (viewerId: string | null) => withoutAgeRestricted([TEA, GIN], ({ ageLevel }) => ageLevel, viewerId);

describe('an adult product without a tribe', () => {
	it.each([
		['signed out', null],
		['signed in without a proven age', 'someone'],
	])('is withheld from a visitor who is %s', async (_name, viewerId) => {
		await expect(productPage(GIN, viewerId)).rejects.toBeInstanceOf(AgeRestrictedError);
		expect(await search(viewerId)).toEqual([TEA]);

		const refusal = await productApi(GIN, viewerId);
		expect(refusal.status).toBe(403);
		const words = await refusal.text();
		expect(words).toContain('age_restricted');
		expect(words).not.toContain(GIN.name);
	});

	it('is shown to an adult whose age is proven', async () => {
		proof.provenAgeLevel.mockResolvedValue(18);
		expect(await productPage(GIN, 'adult')).toBe(GIN);
		expect(await search('adult')).toEqual([TEA, GIN]);
		expect(proof.provenAgeLevel).toHaveBeenCalledTimes(2);
	});

	it('stays withheld while the proof cannot be read', async () => {
		proof.provenAgeLevel.mockRejectedValue(new Error('service down'));
		await expect(productPage(GIN, 'adult')).rejects.toBeInstanceOf(AgeRestrictedError);
	});
});

describe('lower age levels', () => {
	it('are open to a person without a proven age, and closed to one proven to be younger', async () => {
		await expect(requireAgeAdmission(16, null)).resolves.toBeUndefined();
		proof.provenAgeLevel.mockResolvedValue(12);
		await expect(requireAgeAdmission(12, 'teen')).resolves.toBeUndefined();
		await expect(requireAgeAdmission(16, 'teen')).rejects.toBeInstanceOf(AgeRestrictedError);
	});
});
