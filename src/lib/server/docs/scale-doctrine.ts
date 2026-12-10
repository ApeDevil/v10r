/**
 * The Scale-Appropriate Architecture doctrine as the /scalability page quotes it: the credo and the
 * decision rules, read in the build from their one canonical page, so the page can never state a
 * rule the doctrine no longer has. Throws when the page loses either, which stops the build.
 */
import { getRawMarkdown } from './manifest';
import { markdownSection, plainText } from './markdown-sections';

export const SCALE_DOCTRINE_SOURCE = 'docs/foundation/scale-appropriate-architecture.md';

export interface ScaleDecisionRule {
	/** The rule in a sentence: "Name the workload before the architecture." */
	rule: string;
	/** What the doctrine says under it. */
	because: string;
}

export interface ScaleDoctrine {
	/** "Name the demand. Find what binds first. …" */
	credo: string;
	rules: ScaleDecisionRule[];
}

export function scaleDoctrine(): ScaleDoctrine {
	const markdown = getRawMarkdown(SCALE_DOCTRINE_SOURCE);
	if (!markdown) throw new Error(`${SCALE_DOCTRINE_SOURCE} is not in the documentation manifest`);
	const quote = markdown.match(/\n((?:> .*\n)+)/)?.[1];
	if (!quote) throw new Error(`${SCALE_DOCTRINE_SOURCE} no longer opens with its credo`);
	const credo = plainText(quote.replace(/^> ?/gm, '').replace(/\s+/g, ' ').trim());

	const section = markdownSection(markdown, 'Decision rules, in order');
	const rules = section
		.split(/\n(?=\d+\. )/)
		.map((item) =>
			item
				.replace(/^\d+\. /, '')
				.replace(/\s+/g, ' ')
				.trim(),
		)
		.flatMap((item) => {
			const lead = item.match(/^\*\*(.+?)\*\*\s*(.*)$/);
			return lead ? [{ rule: plainText(lead[1]), because: plainText(lead[2]) }] : [];
		});
	if (rules.length < 5) throw new Error(`${SCALE_DOCTRINE_SOURCE} no longer lists its decision rules`);
	return { credo, rules };
}
