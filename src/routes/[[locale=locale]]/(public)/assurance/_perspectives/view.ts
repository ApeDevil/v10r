import type { Locale } from '#lib/i18n/index.ts';
import type { AssuranceDoctrine } from '#lib/server/docs/assurance-doctrine.ts';
import type { ChangeStatus } from '#lib/server/docs/cost-discipline.ts';
import type { AdaptationKind, CriticalityLevel } from '#lib/server/docs/resource-adaptation.ts';
import type { AssuranceCopy } from '../page-copy.ts';
import type { TeachingFigures } from './teaching-figures.ts';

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
	hrefs: {
		doctrine: string | null;
		formal: string | null;
		pressure: string;
		costSafety: { href: string; title: string } | null;
	};
	/** Criticality per operation and the program's safety and privacy claims, from the code and the canonical page. */
	criticality: {
		levels: { level: CriticalityLevel; operations: string[]; underPressure: string; neverLoses: string }[];
		claims: {
			kind: AdaptationKind;
			rows: { claim: string; criticality: CriticalityLevel; heldBy: string; status: ChangeStatus }[];
		}[];
		statuses: { status: ChangeStatus; count: number; share: number }[];
		summary: string;
	};
	figures: TeachingFigures;
}
