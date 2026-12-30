import * as m from '#lib/paraglide/messages.js';
import type { FolderProblem } from '#lib/workspace/folder-connection.ts';
import type { MovedFile, StorageRefusalReason } from '#lib/workspace/storage.ts';
import type { LocalProblem, NotImportedFile } from './local-workspace-session.svelte.ts';
import { adoptabilityOf, endingOf, folderOf, nameOf, type RearrangeProblem } from './project-tree.ts';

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

export function movedText(moved: readonly MovedFile[]): string {
	if (moved.length > 1) return m.workspace_local_moved_many({ count: moved.length });
	const [{ from, to, sameContent }] = moved;
	const names = folderOf(from) === folderOf(to) ? { from: nameOf(from), to: nameOf(to) } : { from, to };
	return sameContent ? m.workspace_local_moved(names) : m.workspace_local_moved_maybe(names);
}

export const refusalText = (reason: StorageRefusalReason) =>
	(REFUSAL_TEXT[reason] ?? m.workspace_local_refused_failed)();

const encodingText = (name: string, reason: StorageRefusalReason) =>
	(reason === 'invalid-content' || reason === 'damaged') && endingOf(name) === '.csv'
		? m.workspace_local_csv_encoding()
		: null;

/** Why a document cannot be read, with what a person can do about it. */
export const unreadableText = (name: string, reason: StorageRefusalReason) =>
	[refusalText(reason), encodingText(name, reason)].filter(Boolean).join(' ');

const RICH_TEXT = /\.rtf$/i;
const IMPORTABLE = /\.(?:docx|xls[xm])$/i;
const WORD = /\.(?:docx?|odt|pages)$/i;
const SHEET = /\.(?:xlsx?|xlsm|ods|numbers)$/i;

/** A file of another program. What helps depends on which one. */
function notOpenableText(name: string): string {
	if (adoptabilityOf(name) !== 'impossible') return m.workspace_local_not_openable_join({ name });
	if (IMPORTABLE.test(name)) return m.workspace_local_not_openable_import({ name });
	if (RICH_TEXT.test(name)) return m.workspace_local_not_openable_rich_text({ name });
	if (WORD.test(name)) return m.workspace_local_not_openable_word({ name });
	if (SHEET.test(name)) return m.workspace_local_not_openable_sheet({ name });
	return m.workspace_local_not_openable_other({ name });
}

interface RefusedKind {
	/** Begins in lower case where the language allows it, because it stands in a list. */
	label: () => string;
	advice: () => string;
}

const REFUSED_KINDS = {
	word: { label: m.workspace_local_refused_word, advice: m.workspace_local_refused_word_help },
	richText: { label: m.workspace_local_refused_rich_text, advice: m.workspace_local_refused_rich_text_help },
	sheet: { label: m.workspace_local_refused_sheet, advice: m.workspace_local_refused_sheet_help },
	table: { label: m.workspace_local_refused_table, advice: m.workspace_local_csv_encoding },
	encoding: { label: m.workspace_local_refused_encoding, advice: m.workspace_local_refused_encoding_help },
	large: { label: m.workspace_local_refused_large, advice: m.workspace_local_refused_large_help },
	protected: { label: m.workspace_local_refused_protected, advice: m.workspace_local_refused_protected_help },
	broken: { label: m.workspace_local_refused_broken, advice: m.workspace_local_refused_broken_help },
	wide: { label: m.workspace_local_refused_wide, advice: m.workspace_local_refused_wide_help },
	other: { label: m.workspace_local_refused_other, advice: m.workspace_local_refused_other_help },
} satisfies Record<string, RefusedKind>;

function refusedKindOf({ name, reason }: NotImportedFile): RefusedKind {
	if (reason === 'protected') return REFUSED_KINDS.protected;
	if (IMPORTABLE.test(name) && reason === 'damaged') return REFUSED_KINDS.broken;
	if (reason === 'too-large') return SHEET.test(name) ? REFUSED_KINDS.wide : REFUSED_KINDS.large;
	if (reason === 'invalid-content') return endingOf(name) === '.csv' ? REFUSED_KINDS.table : REFUSED_KINDS.encoding;
	if (reason !== 'invalid-path') return { label: REFUSED_KINDS.other.label, advice: () => refusalText(reason) };
	if (RICH_TEXT.test(name)) return REFUSED_KINDS.richText;
	if (WORD.test(name)) return REFUSED_KINDS.word;
	return SHEET.test(name) ? REFUSED_KINDS.sheet : REFUSED_KINDS.other;
}

export interface RefusedGroup {
	label: string;
	advice: string;
	names: readonly string[];
}

/** The files that an import left out, one group for each kind and each thing a person can do about it. */
export function refusedGroups(files: readonly NotImportedFile[]): RefusedGroup[] {
	const groups = new Map<string, RefusedGroup & { names: string[] }>();
	for (const file of files) {
		const kind = refusedKindOf(file);
		const [label, advice] = [kind.label(), kind.advice()];
		const group = groups.get(label + advice) ?? { label, advice, names: [] };
		group.names.push(file.name);
		groups.set(label + advice, group);
	}
	return [...groups.values()];
}

export const notImportedText = (files: readonly NotImportedFile[]) =>
	m.workspace_local_not_imported({
		kinds: refusedGroups(files)
			.map(({ label, names }) => `${label} (${names.length})`)
			.join(', '),
	});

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
