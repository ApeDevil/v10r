/**
 * What on the landing page can be read aloud: the "Use it with your agent" section's heading with its line,
 * then its explanation of how a pattern gets into a project, in that order; never the command or the
 * example sites below them. About 50 words, under the policy's 60 (`#lib/read-aloud/eligibility.ts`): an `always`
 * reading, because it is the page's one explanation and padding it would make it worse. The rest
 * of the page is a title, a tagline, labels and links.
 */
export const HOME_READING = ['home-instances-intro', 'home-instances-description'] as const;
