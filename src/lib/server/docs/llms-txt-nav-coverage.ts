import { PROD_ORIGIN } from './llms-txt';

export interface UnlinkedNavSection {
	readonly reason: string;
	readonly rationale: 'recorded' | 'unconfirmed';
}

export const UNLINKED_NAV_SECTIONS: Readonly<Record<string, UnlinkedNavSection>> = {
	'/': {
		reason: 'The landing page: the title and summary at the top of llms.txt describe the project instead.',
		rationale: 'unconfirmed',
	},
	'/docs/pattern-library': {
		reason:
			'Listed by its records and documents: every pattern and published doc is linked as Markdown in the file of its area under Pattern Library and Documentation (docs/blueprint/architecture/agent-experience.md).',
		rationale: 'recorded',
	},
};

export function linksNavSection(llmsTxt: string, href: string): boolean {
	return llmsTxt.includes(`](${PROD_ORIGIN}${href})`);
}

export function navSectionsWithoutCoverage(navHrefs: readonly string[], llmsTxt: string): string[] {
	return navHrefs.filter((href) => !linksNavSection(llmsTxt, href) && !(href in UNLINKED_NAV_SECTIONS));
}
