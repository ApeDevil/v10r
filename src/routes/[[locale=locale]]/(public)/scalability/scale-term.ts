/**
 * A word of the scale model in the page's locale: by its exact text, else by the text with its
 * figures as `#`, since the model writes counts and bounds into its sentences.
 */
export function scaleTerm(terms: Record<string, string>, text: string): string {
	const figures = text.match(/\d+/g) ?? [];
	let next = 0;
	return terms[text] ?? terms[text.replace(/\d+/g, '#')]?.replace(/#/g, () => figures[next++] ?? '') ?? text;
}
