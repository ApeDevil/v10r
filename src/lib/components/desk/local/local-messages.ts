import * as m from '#lib/paraglide/messages.js';
import type { FolderProblem } from '#lib/workspace/folder-connection.ts';
import type { StorageRefusalReason } from '#lib/workspace/storage.ts';
import type { LocalProblem } from './local-workspace-session.svelte.ts';
import type { RearrangeProblem } from './project-tree.ts';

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
	}
}
