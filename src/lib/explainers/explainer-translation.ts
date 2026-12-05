/**
 * An explainer in another language without a second definition of it. Everything that says
 * what the technology is (elements and the features that draw them, steps and what moves in
 * them, conventions, bases, references) is stated once, in the explainer; a language adds only
 * the words, as a catalog from each English text to its translation.
 *
 * The English text is the key on purpose, as in gettext: a changed sentence finds no
 * translation and falls back to English instead of showing an outdated one, and a test can list
 * what a catalog is missing or no longer needs (`explainerTexts`).
 *
 * Not translated: the title, which is the subject's own name in its hierarchy and the label the
 * reader navigates by, and references, which are cited as published.
 */
import type { TechnologyExplainer } from './technology-explainer.ts';

/** English text → its translation, for one language. */
export type ExplainerCatalog = Readonly<Record<string, string>>;

/** Every text of an explainer a language translates, in reading order, each once. */
export function explainerTexts(explainer: TechnologyExplainer): string[] {
	const texts = [
		explainer.summary,
		explainer.qualification,
		explainer.sequenceTitle,
		...explainer.steps.flatMap((step) => [step.title, step.text]),
		...explainer.elements.flatMap((element) => [element.label, element.description]),
		...(explainer.conventions ?? []).map((convention) => convention.label),
		...explainer.sections.flatMap((section) => [section.heading, ...section.paragraphs]),
	];
	return [...new Set(texts.filter((text): text is string => Boolean(text)))];
}

/** The explainer with each text the catalog translates replaced; English wherever it does not. */
export function translatedExplainer(explainer: TechnologyExplainer, catalog?: ExplainerCatalog): TechnologyExplainer {
	if (!catalog) return explainer;
	const say = (text: string) => catalog[text] || text;
	return {
		...explainer,
		summary: say(explainer.summary),
		...(explainer.qualification ? { qualification: say(explainer.qualification) } : {}),
		...(explainer.sequenceTitle ? { sequenceTitle: say(explainer.sequenceTitle) } : {}),
		steps: explainer.steps.map((step) => ({ ...step, title: say(step.title), text: say(step.text) })),
		elements: explainer.elements.map((element) => ({
			...element,
			label: say(element.label),
			description: say(element.description),
		})),
		...(explainer.conventions
			? { conventions: explainer.conventions.map((convention) => ({ ...convention, label: say(convention.label) })) }
			: {}),
		sections: explainer.sections.map((section) => ({
			...section,
			heading: say(section.heading),
			paragraphs: section.paragraphs.map(say),
		})),
	};
}
