/**
 * What the six perspectives of `/code-garden` draw, put together in the build (`+page.server.ts`)
 * from the sources the page reads: the canonical doctrine, the examples, the retention schedule and
 * the published documents. Nothing is written here a second time.
 */
import type { ReadAloudLabels } from '#lib/read-aloud/labels.ts';
import type { SelfExpressiveDoctrine } from '#lib/server/docs/self-expressive-doctrine.ts';
import type { ExpressionExample } from '../expression-examples.ts';
import type { GardenCopy } from '../page-copy.ts';

export interface GardenView {
	copy: GardenCopy;
	doctrine: SelfExpressiveDoctrine;
	examples: readonly ExpressionExample[];
	/** Localized addresses: the sibling disciplines and the canonical doctrine (null when unpublished). */
	hrefs: { ontology: string; ced: string; doctrine: string | null };
	/** Figures read in the build, formatted for the locale. */
	measured: { retentionRules: string; gatesNamed: string };
	/** The doctrine's own historical report on comments, quoted as reported, not re-measured. */
	reportedComments: string;
	/** The Read aloud labels of the section titled `section`, in the locale being built (`reading-targets.ts`). */
	readAloud: (section: string) => ReadAloudLabels;
}

/** The last two segments of a path, the part a reader needs inside a drawing. */
export function shortPath(path: string): string {
	return path.replace(/\/$/, '').split('/').slice(-2).join('/') + (path.endsWith('/') ? '/' : '');
}
