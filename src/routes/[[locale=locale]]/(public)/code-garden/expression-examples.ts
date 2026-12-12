/**
 * The Expression perspective's examples: the same intention written comment-dependent, then
 * domain-expressive and enforced. Two are illustrative and say so; the third is lifted from this
 * repository, and `perspectives.test.ts` fails when its excerpt no longer appears in the files it
 * names, so the page cannot show code the repository has stopped having. The code is the code, in
 * English, in every locale.
 */

export interface ExpressionExample {
	id: string;
	title: string;
	/** Illustrative code is written for the page; repository code is quoted from `excerpts`. */
	provenance: 'illustrative' | 'repository';
	before: string;
	after: string;
	what: string;
	how: string;
	/** The comment worth keeping, or why none is needed. */
	why: string;
	expected: string;
	/** Each file the `after` code is quoted from, and the lines that must still be in it. */
	excerpts: readonly { path: string; lines: readonly string[] }[];
}

const RETENTION_ROW =
	"{ id: 'analytics-events', dataset: 'analytics.events', days: 60, action: 'delete', job: 'analytics-cleanup' },";
const RETENTION_READ = "const eventCutoff = retentionCutoff('analytics-events');";

export const EXPRESSION_EXAMPLES: readonly ExpressionExample[] = [
	{
		id: 'name',
		title: 'A name instead of a narrating comment',
		provenance: 'illustrative',
		before: `// true if the trial has run out
function check(u: Account, d: Date) {
	return d.getTime() - u.created.getTime() > 14 * 86_400_000;
}`,
		after: `const TRIAL_DAYS = 14;

function trialHasEnded(account: Account, now: Date): boolean {
	return daysBetween(account.createdAt, now) > TRIAL_DAYS;
}`,
		what: 'trialHasEnded(account, now): boolean. The signature says it; the comment that said it is gone.',
		how: 'The body speaks in the domain’s unit, days, and names the policy instead of hiding it in a product of milliseconds.',
		why: 'None needed here. Had the 14 days come from a contract, one line where TRIAL_DAYS is declared would say so: that is a why.',
		expected: 'A test: an account created 15 days ago has an ended trial; one created today does not.',
		excerpts: [],
	},
	{
		id: 'constraint',
		title: 'A rule the schema holds, not a comment',
		provenance: 'illustrative',
		before: `// status is one of 'draft', 'published', 'archived'
status: text('status').notNull(),`,
		after: `export const postStatus = blogSchema.enum('post_status', ['draft', 'published', 'archived']);

status: postStatus('status').notNull(),`,
		what: 'The enum’s name and members: the rule is part of the data model, readable in the schema.',
		how: 'The column is declared with the enum; nothing else has to remember the list.',
		why: 'Only what the schema cannot say, such as why a member must never be renamed while stored rows use it.',
		expected:
			'The database refuses a fourth value. A client-side mirror of an enum is bound by a drift test, as src/lib/types/db-enums.drift.test.ts binds this repository’s.',
		excerpts: [],
	},
	{
		id: 'owner',
		title: 'One owner instead of a window in every job',
		provenance: 'repository',
		before: `// in each sweep job, its own copy of the window
const cutoff = new Date(Date.now() - 60 * 24 * 60 * 60 * 1000);`,
		after: `// src/lib/server/retention/schedule.ts
${RETENTION_ROW}

// src/lib/server/jobs/analytics-cleanup.ts
${RETENTION_READ}`,
		what: "A retention rule with a stable id, read by name: retentionCutoff('analytics-events').",
		how: 'The window is declared once in the schedule; the job, the public privacy page and the reader-facing copy all read it.',
		why: 'Kept above the row in the schedule: “Anonymous analytics lane. The shortest window of the three lanes because these rows are pseudonymous personal data (Art 6(1)(f), detail only with consent).” The code cannot say that; the comment must.',
		expected:
			'src/lib/server/retention/schedule.gate.test.ts fails when a job hard-codes a window, or a rule names a job that does not exist.',
		excerpts: [
			{
				path: 'src/lib/server/retention/schedule.ts',
				lines: [
					RETENTION_ROW,
					'// Anonymous analytics lane. The shortest window of the three lanes because these',
					'// rows are pseudonymous personal data (Art 6(1)(f), detail only with consent).',
				],
			},
			{ path: 'src/lib/server/jobs/analytics-cleanup.ts', lines: [RETENTION_READ] },
		],
	},
];
