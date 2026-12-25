export const GROUPS = {
	approval: 'An assistant changes, deletes or sends stored work without the decision of its owner.',
	authority: 'Text from a document, a peer or a model gains a tool, a scope or trust it was never given.',
	access: 'Someone without the right session or token acts as an account, or more is granted than was decided.',
	crossing: 'One person receives an answer, a draft or a row that belongs to another.',
	secrets: 'A credential or key can be read from a log, a page, an error or the database.',
	traces: 'What a person typed, heard or did is kept or sent without them knowing.',
	work: 'Saved or unsaved work of a person is overwritten or disappears.',
	effects: 'A step runs twice, or a stale run writes behind a finished one.',
	hostile: 'Data from outside is run as code or drawn as markup.',
} as const;

/** What would close the open part, or nothing when the claim is proved. */
export type Closing = 'test' | 'review' | 'PostgreSQL rehearsal' | 'browser' | 'real device' | 'platform logs';

interface Finding {
	/** `asserted`: a kept test now holds the missing part. `rehearsed`: a run of this goal showed it, no gate keeps it. */
	result: 'asserted' | 'rehearsed';
	by: string;
	/** The part that stays open after the finding. */
	left?: string;
}

export interface Judgment {
	group: keyof typeof GROUPS;
	/** What goes wrong for whom if this claim is false. Open claims only. */
	risk?: string;
	closes?: Closing;
	found?: Finding;
}

const AUTHORITY_TEST = 'src/routes/api/ai/approval-authority.pglite.test.ts';
const RACE = 'approval race on PostgreSQL 16';
const VOICE_SPECS = 'tests/browser/read-aloud.spec.ts and read-aloud-showcase.spec.ts, run again';
const CONTAINER = 'scripts/external-service/smoke.sh';

const proved = (group: Judgment['group']): Judgment => ({ group });
const open = (group: Judgment['group'], closes: Closing, risk: string, found?: Finding): Judgment => ({
	group,
	risk,
	closes,
	...(found ? { found } : {}),
});
const asserted = (left?: string): Finding => ({ result: 'asserted', by: AUTHORITY_TEST, ...(left ? { left } : {}) });
const rehearsed = (by: string, left?: string): Finding => ({ result: 'rehearsed', by, ...(left ? { left } : {}) });

export const JUDGMENTS: Record<string, Judgment> = {
	'agent-actions#result-never-authorizes': open(
		'approval',
		'test',
		'A forged browser result deletes a file.',
		asserted(),
	),
	'generative-ui#press-not-approval': open(
		'approval',
		'test',
		'A button the model drew runs a waiting plan.',
		asserted(),
	),
	'deskbot-approval-gate#approval-binds-execution': open(
		'approval',
		'test',
		'After the yes, the model decides again and does something else.',
		asserted(),
	),
	'deskbot-approval-gate#undo-outside-tool-surface': open(
		'approval',
		'test',
		'The model undoes a change its owner approved.',
		asserted(),
	),
	'agent-to-agent#approved-listed-delegation': open(
		'approval',
		'test',
		"The owner's model goes to another organisation before they agree.",
		asserted(),
	),
	'ai-surfaces#chatbot-no-desk-effects': open('approval', 'test', 'The public chatbot changes desk files.', asserted()),
	'untrusted-content-boundary#egress-needs-approval': open(
		'approval',
		'test',
		'A tool sends private text out on the word of a document.',
		asserted('Follow the imports of each tool module, so that a new tool with its own network call is found.'),
	),
	'agentic-architecture#remote-answer-is-claim': open(
		'approval',
		'browser',
		'A peer writes "approved" and is believed.',
		asserted('That the page never shows an MCP answer as verified.'),
	),
	'deskbot-approval-gate#approval-single-use': open(
		'approval',
		'PostgreSQL rehearsal',
		'Two clicks at once run one plan twice.',
		rehearsed(RACE),
	),
	'deskbot-approval-gate#tool-layer-sentinel': open(
		'approval',
		'review',
		'One write tool without the gate changes a file at once.',
	),
	'deskbot-approval-gate#undo-owner-only': open(
		'approval',
		'test',
		'A stranger spends the only undo of a plan.',
		rehearsed(RACE, 'Assert the owner condition on every caller of the claim, or that there is one caller.'),
	),
	'ai-tool-harness#risk-tier-approval': open('approval', 'review', 'A destructive tool is treated as a harmless one.'),
	'ai-tool-harness#single-mutation-door': open(
		'approval',
		'test',
		'A tool reaches a desk write past the scope and approval check.',
	),
	'agent-actions#client-tool-not-server': open('approval', 'review', 'A browser action is replayed as a server write.'),
	'agent-actions#continue-only-settled': open(
		'approval',
		'test',
		'Reopening a chat lets the assistant go on past a waiting plan.',
	),
	'mcp-client#external-user-origin-write': open(
		'approval',
		'review',
		'An outside tool that writes is run as a reading one.',
	),
	'agent-to-agent#remote-answer-is-claim': open(
		'approval',
		'test',
		'A refused or broken review is reported as a checked one.',
	),
	'multi-client-core#userid-by-closure': open(
		'access',
		'test',
		'A visitor without a session gets desk tools.',
		asserted(),
	),
	'multi-client-core#manifest-fail-closed': open(
		'access',
		'test',
		'An assistant may do more than the person it works for.',
	),
	'agentic-architecture#hints-only-raise-risk': open(
		'authority',
		'test',
		'A peer labels a destructive skill as harmless and the approval is skipped.',
	),
	'agent-actions#registered-operations-only': open(
		'hostile',
		'review',
		'The model sends a script or selector that the browser runs.',
	),
	'agent-to-agent#pinned-allowlisted-egress': open(
		'authority',
		'review',
		'A peer card points the server at an address inside the network.',
	),
	'agent-to-agent#no-shared-task-store': open('crossing', 'test', "One caller reads another caller's task."),
	'agentic-parametric-modeling#requires-account': open(
		'access',
		'test',
		'A revoked or foreign token still reaches the modelling service.',
	),
	'agentic-parametric-modeling#definition-not-code': open(
		'hostile',
		'test',
		'A model definition carries a script or file path into the engine.',
	),
	'agentic-parametric-modeling#nothing-stored': open('traces', 'test', 'A private design is kept on the server.'),
	'agentic-parametric-modeling#never-logged': open('traces', 'platform logs', 'A private design is readable in a log.'),
	'resource-entitlement#validated-class': open(
		'access',
		'review',
		'An unconfirmed session receives the allowance of an account.',
	),
	'resource-entitlement#consent-apart': open(
		'access',
		'test',
		'A person who refuses analytics loses part of the service.',
	),
	'resilience-policy#fallback-drops-privileges': open(
		'access',
		'test',
		'An outage opens what is closed while everything works.',
	),
	'stale-while-revalidate#stale-not-security-state': open(
		'access',
		'test',
		'A withdrawn right works until a cache ends.',
	),
	'optimistic-mutation#security-never-optimistic': open(
		'access',
		'test',
		'A page shows a right as granted or withdrawn before the server decided.',
	),
	'mcp-protocol-evolution#throw-generic-error': open(
		'secrets',
		'test',
		'An error text with internal detail reaches an outside client.',
	),
	'mcp-authorization#no-secret-logging': open(
		'secrets',
		'platform logs',
		'Whoever reads the logs can use a code, verifier or client secret.',
	),
	'external-service-runtime#browser-never-calls': open(
		'secrets',
		'browser',
		'A page needs, and so shows, the credential or address of the service.',
	),
	'external-service-runtime#service-checked-bearer': open(
		'access',
		'review',
		'Anyone who finds the address can use the service.',
		rehearsed(CONTAINER, 'A review of the constant-time comparison; no gate runs the container.'),
	),
	'external-service-runtime#rotation-without-gap': open(
		'access',
		'test',
		'Changing the credential locks the site out, or the old one never ends.',
		rehearsed(CONTAINER, 'Requests sent without a pause while the credential changes.'),
	),
	'external-service-runtime#no-secret-in-output': open(
		'secrets',
		'test',
		'The credential is readable in a log or an error.',
		rehearsed(CONTAINER, 'Assert that a thrown error carries neither credential nor origin.'),
	),
	'multi-source-aggregation#sealed-admin-credentials': open(
		'secrets',
		'test',
		'A vendor credential reaches a browser.',
	),
	'encryption-key-ring#sealed-under-current-key': open(
		'secrets',
		'test',
		'A secret saved after a rotation still depends on the old, exposed key.',
	),
	'encryption-key-ring#keys-never-persisted': open('secrets', 'test', 'The key lies beside the data it protects.'),
	'form-draft-recovery#no-credentials-stored': open(
		'secrets',
		'review',
		'A password stays readable in the storage of a shared browser.',
	),
	'layered-rag#single-tenant-filter': open('crossing', 'test', "An answer quotes another person's documents."),
	'hierarchical-cache#declared-owner-scope': open('crossing', 'test', 'A personal value is kept where everyone reads.'),
	'hierarchical-cache#key-encodes-inputs': open('crossing', 'review', "One person's answer is served to the next."),
	'singleflight#equivalent-work-coalesced': open(
		'crossing',
		'review',
		"Two people asking at the same moment share one person's answer.",
	),
	'bounded-work-coalescing#exact-identity-joins': open(
		'crossing',
		'review',
		'A request joins work that was started with other rights.',
	),
	'read-aloud#on-device-voice-only': open(
		'traces',
		'real device',
		'A network voice receives the text a person is reading.',
		rehearsed(VOICE_SPECS, 'One real browser with a network voice installed: no request leaves while it reads.'),
	),
	'read-aloud#nothing-leaves-the-device': open(
		'traces',
		'real device',
		'What a person listens to is visible to a third party.',
	),
	'read-aloud#verified-provisioning': open(
		'traces',
		'review',
		'A changed voice file is run, or fetched before the reader agrees.',
		rehearsed(VOICE_SPECS, 'Review the six checks as one group.'),
	),
	'data-meaning-efficiency#aggregate-first': open(
		'traces',
		'test',
		'A counter that needs no identity keeps a trail of each person.',
	),
	'name-check#name-never-logged': open('traces', 'test', 'An unpublished product name is readable in logs or tables.'),
	'provenance-record#erasure-decision-stated': open('traces', 'test', 'Erasing an account leaves its traces behind.'),
	'provenance-record#evidence-append-only': open(
		'effects',
		'test',
		'The record of who approved a change can be rewritten.',
	),
	'desk-workspace#desktop-tree-persisted': open(
		'work',
		'test',
		'Opening the desk on a phone destroys the saved layout.',
	),
	'desk-workspace#schema-field-parity': open('work', 'test', 'A saved layout silently loses a part.'),
	'adaptive-feature-supply#edits-outlive-component': open('work', 'browser', 'Edits vanish when a panel is reopened.'),
	'optimistic-mutation#confirmed-stored-separately': open(
		'work',
		'test',
		'A page shows a value as saved that the server never confirmed.',
	),
	'asset-production-pipeline#write-once-owner-scoped-store': open(
		'work',
		'test',
		'A job replaces a kept file, or publishes one by itself.',
	),
	'pim-sheet-transform#runs-never-overwrite': open(
		'work',
		'test',
		'Two runs at the same moment write into one folder.',
	),
	'versioned-document-session#base-version-cas': open(
		'work',
		'PostgreSQL rehearsal',
		'Two saves of one version both succeed and one is lost.',
		rehearsed('two-writer rehearsal on PostgreSQL 16'),
	),
	'versioned-document-session#one-unsaved-place': open(
		'work',
		'browser',
		'Closing one of two tabs loses unsaved work.',
	),
	'versioned-document-session#conflict-user-resolved': open(
		'work',
		'test',
		'The last save silently wins over the work of another tab.',
	),
	'versioned-document-session#session-outlives-component': open('work', 'test', 'Closing a panel drops the last edit.'),
	'dynamic-attributes#nothing-lost-silently': open('work', 'review', 'Changing a field type deletes its values.'),
	'dynamic-attributes#no-code-in-data': open('hostile', 'test', 'A stored field definition is evaluated.'),
	'dynamic-attributes#one-codec-guards-writes': open(
		'work',
		'test',
		'A record the reader cannot parse is overwritten.',
	),
	'dynamic-attributes#versioned-stale-save': open('work', 'review', 'A stale save replaces newer values.'),
	'architecture-engineering#models-untrusted-fail-closed': open(
		'hostile',
		'test',
		'A shared model runs markup in the page of whoever opens it.',
	),
	'generative-ui#surface-is-data': open('hostile', 'review', 'A model puts a script into the page.'),
	'generative-ui#policy-before-core': open(
		'hostile',
		'review',
		'A crafted surface reaches the renderer unchecked and stalls the page.',
	),
	'deskbot-approval-gate#interrupted-run-fenced': open(
		'effects',
		'PostgreSQL rehearsal',
		'A run reported as stopped goes on changing files.',
		rehearsed(RACE),
	),
	'deskbot-approval-gate#undo-is-compensation': open('effects', 'review', 'Undo overwrites what the user did since.'),
	'job-scheduling#idempotent-jobs': open('effects', 'test', 'A job delivered twice deletes or sends twice.'),
	'critical-path-deferred-tail#deferred-idempotent': open(
		'effects',
		'test',
		'Deferred work that is cut off or repeated leaves wrong rows.',
	),
	'critical-path-deferred-tail#acked-writes-critical': open(
		'effects',
		'test',
		'The page says "saved" and the write is lost with the function.',
	),
	'resilience-policy#retry-idempotent-only': open('effects', 'review', 'A retry repeats an act that already happened.'),
	'durable-step-execution#conditional-transitions': open(
		'effects',
		'PostgreSQL rehearsal',
		'Two workers move one row through the same step.',
		rehearsed(`${RACE}; outbox race on PostgreSQL 16`, 'The delivery states of the outbox and the database operation.'),
	),
	'durable-step-execution#lease-paired-fence': open(
		'effects',
		'PostgreSQL rehearsal',
		'A stalled worker writes behind the one that replaced it.',
		rehearsed(RACE, 'The leases other than the one of a plan run.'),
	),
	'durable-step-execution#receipt-same-transaction': open(
		'effects',
		'test',
		'A change happens without a receipt and cannot be undone.',
	),
	'durable-step-execution#stable-step-identity': open(
		'effects',
		'test',
		'A retry repeats a step it takes for a new one.',
	),
	'durable-step-execution#external-effects-declared': open(
		'effects',
		'test',
		'A message or payment is sent twice and nobody expected it.',
	),

	'mcp-authorization#bearer-challenge': proved('access'),
	'mcp-authorization#insufficient-scope': proved('access'),
	'mcp-authorization#revocation-next-request': proved('access'),
	'mcp-authorization#unverified-names': proved('access'),
	'ai-surfaces#scope-follows-surface': proved('authority'),
	'ai-surfaces#route-decides-surface': proved('authority'),
	'layered-rag#tools-bind-user': proved('crossing'),
	'asset-production-engine#strict-request': proved('hostile'),
	'encryption-key-ring#reseal-preserves-secret': proved('secrets'),
	'encryption-key-ring#undecryptable-reported-kept': proved('secrets'),
	'encryption-key-ring#opens-for-its-record': proved('secrets'),
	'form-draft-recovery#per-account-keys': proved('crossing'),
	'form-draft-recovery#newer-value-kept': proved('work'),
	'untrusted-content-boundary#origin-reach-declared': proved('authority'),
	'untrusted-content-boundary#user-results-escaped': proved('authority'),
	'untrusted-content-boundary#no-image-unlisted-link': proved('traces'),
	'mcp-client#annotations-only-raise': proved('authority'),
	'mcp-client#drift-withheld-until-review': proved('authority'),
	'mcp-client#no-session-forwarded': proved('secrets'),
	'mcp-client#write-only-proposes': proved('approval'),
	'mcp-client#egress-pinned': proved('authority'),
};
