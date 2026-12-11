import type { Locale } from '#lib/i18n/index.ts';
import type { AssuranceDoctrine } from '#lib/server/docs/assurance-doctrine.ts';
import type { AssuranceCopy } from '../page-copy.ts';

export interface AssuranceRecord {
	id: string;
	title: string;
	kind: string;
	maturity: string;
	href: string;
}

export interface AssuranceView {
	locale: Locale;
	copy: AssuranceCopy;
	doctrine: AssuranceDoctrine;
	records: AssuranceRecord[];
	/** Localized addresses of the canonical documents; null when unpublished. */
	hrefs: { doctrine: string | null; formal: string | null };
}
