import * as m from '#lib/paraglide/messages.js';
import type { FolderProblem } from '#lib/workspace/folder-connection.ts';

export const FOLDER_PROBLEM_TEXT: Record<FolderProblem, () => string> = {
	cancelled: m.workspace_setup_problem_cancelled,
	denied: m.workspace_setup_problem_denied,
	missing: m.workspace_setup_problem_missing,
	'not-empty': m.workspace_setup_problem_not_empty,
	'too-many-files': m.workspace_setup_problem_too_many_files,
	'not-a-workspace': m.workspace_setup_problem_not_a_workspace,
	'different-workspace': m.workspace_setup_problem_different_workspace,
	damaged: m.workspace_setup_problem_damaged,
	'newer-format': m.workspace_setup_problem_newer_format,
	'no-space': m.workspace_setup_problem_no_space,
	'not-writable': m.workspace_setup_problem_not_writable,
	failed: m.workspace_setup_problem_failed,
};
