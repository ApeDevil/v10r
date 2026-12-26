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
	'/docs': {
		reason:
			'Listed by its documents: every published doc is linked as Markdown under Architecture entry points, Pattern Library, Foundation, Blueprint and Stack (docs/blueprint/architecture/agent-experience.md).',
		rationale: 'recorded',
	},
	'/docs/pattern-library': {
		reason: 'Listed by its records: every pattern is linked as Markdown under Pattern Library.',
		rationale: 'recorded',
	},
	'/ontology': { reason: 'Not linked; no reason is recorded.', rationale: 'unconfirmed' },
	'/workflows': { reason: 'Not linked; no reason is recorded.', rationale: 'unconfirmed' },
	'/studio': { reason: 'Not linked; no reason is recorded.', rationale: 'unconfirmed' },
};

export function linksNavSection(llmsTxt: string, href: string): boolean {
	return llmsTxt.includes(`](${PROD_ORIGIN}${href})`);
}

export function navSectionsWithoutCoverage(navHrefs: readonly string[], llmsTxt: string): string[] {
	return navHrefs.filter((href) => !linksNavSection(llmsTxt, href) && !(href in UNLINKED_NAV_SECTIONS));
}
