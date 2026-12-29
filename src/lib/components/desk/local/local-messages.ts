import * as m from '#lib/paraglide/messages.js';
import type { FolderProblem } from '#lib/workspace/folder-connection.ts';
import type { StorageRefusalReason } from '#lib/workspace/storage.ts';
import type { LocalProblem } from './local-workspace-session.svelte.ts';
import { adoptabilityOf, endingOf, type RearrangeProblem } from './project-tree.ts';

const REFUSAL_TEXT: Partial<Record<StorageRefusalReason, () => string>> = {
	missing: m.workspace_local_refused_missing,
	conflict: m.workspace_local_refused_conflict,
	'path-taken': m.workspace_local_refused_path_taken,
	'invalid-path': m.workspace_local_name_unusable,
	'invalid-content': m.workspace_local_refused_invalid_content,
	'too-large': m.workspace_local_refused_too_large,
	'no-space': m.workspace_setup_problem_no_space,
	'access-lost': m.workspace_local_access_lost,
	damaged: m.workspace_local_refused_damaged,
	'newer-format': m.workspace_setup_problem_newer_format,
	'duplicate-project': m.workspace_local_refused_duplicate,
};

const NAME_TEXT: Partial<Record<RearrangeProblem, () => string>> = {
	'path-taken': m.workspace_local_refused_path_taken,
	'not-a-document-ending': m.workspace_local_name_ending,
	'into-itself': m.workspace_local_into_itself,
	'holds-other-files': m.workspace_local_holds_other_files,
};

const RECONNECT_TEXT: Partial<Record<FolderProblem, () => string>> = {
	missing: m.workspace_setup_problem_missing,
	'different-workspace': m.workspace_setup_problem_different_workspace,
	'not-a-workspace': m.workspace_setup_problem_not_a_workspace,
	damaged: m.workspace_setup_problem_damaged,
};

export const refusalText = (reason: StorageRefusalReason) =>
	(REFUSAL_TEXT[reason] ?? m.workspace_local_refused_failed)();

const encodingText = (name: string, reason: StorageRefusalReason) =>
	(reason === 'invalid-content' || reason === 'damaged') && endingOf(name) === '.csv'
		? m.workspace_local_csv_encoding()
		: null;

/** Why a document cannot be read, with what a person can do about it. */
export const unreadableText = (name: string, reason: StorageRefusalReason) =>
	[refusalText(reason), encodingText(name, reason)].filter(Boolean).join(' ');

/** A file of another program. What helps depends on which one. */
function notOpenableText(name: string): string {
	if (adoptabilityOf(name) !== 'impossible') return m.workspace_local_not_openable_join({ name });
	if (/\.(?:docx?|odt|rtf|pages)$/i.test(name)) return m.workspace_local_not_openable_word({ name });
	if (/\.(?:xlsx?|xlsm|ods|numbers)$/i.test(name)) return m.workspace_local_not_openable_sheet({ name });
	return m.workspace_local_not_openable_other({ name });
}

const notImportedText = (files: readonly { name: string; reason: StorageRefusalReason }[]) =>
	[
		m.workspace_local_not_imported(),
		...files.map(({ name, reason }) => {
			if (reason === 'invalid-path' && adoptabilityOf(name) === 'impossible') return notOpenableText(name);
			return `${name}: ${unreadableText(name, reason)}`;
		}),
	].join('\n');

export function problemText(problem: LocalProblem): string {
	switch (problem.kind) {
		case 'refused':
			return `${refusalText(problem.reason)}${problem.doubtful ? ` ${m.workspace_local_doubtful()}` : ''}`;
		case 'name':
			return (NAME_TEXT[problem.problem] ?? m.workspace_local_name_unusable)();
		case 'reconnect':
			return (RECONNECT_TEXT[problem.problem] ?? m.workspace_setup_problem_denied)();
		case 'partly':
			return m.workspace_local_partly({ done: problem.done, wanted: problem.wanted });
		case 'not-openable':
			return notOpenableText(problem.name);
		case 'not-imported':
			return notImportedText(problem.files);
	}
}
