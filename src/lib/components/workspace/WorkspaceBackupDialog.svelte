<!--
@component
Saves all projects, or one of them, as one backup file, and opens such a file: checked first, then added project by project beside what is
there. Without a folder it opens backups and single files in this tab, after saying that nothing else keeps them.
-->
<script lang="ts">
import { tick } from 'svelte';
import { Alert } from '#lib/components/composites/alert/index.ts';
import { Button } from '#lib/components/primitives/button/index.ts';
import { Dialog } from '#lib/components/primitives/dialog/index.ts';
import { FileInput } from '#lib/components/primitives/file-input/index.ts';
import { Progress } from '#lib/components/primitives/progress/index.ts';
import { formatDate } from '#lib/i18n/index.ts';
import * as m from '#lib/paraglide/messages.js';
import { type CreatedBackup, createBackup } from '#lib/workspace/create-backup.ts';
import { newProjectId, type ProjectId } from '#lib/workspace/identity.ts';
import type { JobProgress } from '#lib/workspace/index-project.ts';
import { type ImportedFiles, importFiles } from '#lib/workspace/loose-files.ts';
import {
	type BackedUpProject,
	type Backup,
	type BackupProblem,
	openBackup,
	restoreFromBackup,
} from '#lib/workspace/open-backup.ts';
import { PICTURE_ENDINGS } from '#lib/workspace/pictures.ts';
import { DOCUMENT_ENDINGS } from '#lib/workspace/portable-path.ts';
import { backupFileName, startDownload } from '#lib/workspace/start-download.ts';
import type { StorageRefusalReason } from '#lib/workspace/storage.ts';
import {
	createTabWorkspace,
	TAB_BACKUP_LIMITS,
	type TabWorkspace,
	type WorkspacePlace,
} from '#lib/workspace/tab-workspace.ts';
import type { StartedBackup } from '#lib/workspace/workspace-session.ts';
import ProjectSelect from './ProjectSelect.svelte';

interface Props {
	open: boolean;
	locale: string;
	/** The workspace that is open now, or null when there is none. */
	place: WorkspacePlace | null;
	/** Called when something is opened while no workspace is. */
	onopenedintab: (tab: TabWorkspace) => void;
	onprojectadded?: () => void;
	onbackedup?: (backup: StartedBackup) => void;
}

let { open = $bindable(), locale, place, onopenedintab, onprojectadded, onbackedup }: Props = $props();

type Added = 'added' | 'taken';
type Step =
	| { name: 'start' }
	| { name: 'started'; fileName: string; backup: CreatedBackup }
	| { name: 'found'; backup: Backup }
	| { name: 'files'; outcome: ImportedFiles };
type Problem = BackupProblem | StorageRefusalReason | 'unknown';

const PROBLEM_TEXT: Partial<Record<Problem, () => string>> = {
	'not-a-backup': m.workspace_backup_problem_not_a_backup,
	damaged: m.workspace_backup_problem_damaged,
	repacked: m.workspace_backup_problem_repacked,
	'unsafe-path': m.workspace_backup_problem_unsafe_path,
	'too-large': m.workspace_backup_problem_too_large,
	'newer-format': m.workspace_backup_problem_newer_format,
	'no-space': m.workspace_backup_problem_no_space,
	'access-lost': m.workspace_backup_problem_access_lost,
	unknown: m.workspace_backup_problem_unknown,
};

let step = $state.raw<Step>({ name: 'start' });
let problem = $state<Problem | null>(null);
let work = $state.raw<{ label: string; progress: JobProgress | null; stop: AbortController } | null>(null);
let chosen = $state('all');
let added = $state<Record<string, Added>>({});
let content = $state<HTMLElement>();

const isTab = $derived(place?.kind !== 'folder');
const storage = $derived(place?.kind === 'tab' ? place.tab.storage : (place?.storage ?? null));

$effect(() => {
	if (!open) return;
	step = { name: 'start' };
	problem = null;
	chosen = 'all';
	return () => work?.stop.abort();
});

async function goTo(next: Step) {
	step = next;
	await tick();
	content?.focus();
}

/** Runs one job at a time. Closing the dialog cancels it, and a cancelled job changes nothing on the screen. */
async function run<T>(
	label: string,
	job: (watch: { signal: AbortSignal; onProgress: (progress: JobProgress) => void }) => Promise<T>,
): Promise<T | null> {
	const stop = new AbortController();
	problem = null;
	work = { label, progress: null, stop };
	try {
		return await job({
			signal: stop.signal,
			onProgress: (progress) => {
				if (work?.stop === stop) work = { label, progress, stop };
			},
		});
	} catch {
		problem = 'failed';
		return null;
	} finally {
		if (work?.stop === stop) work = null;
	}
}

async function save() {
	if (!storage) return;
	const tab = place?.kind === 'tab' ? place.tab : null;
	const from = storage;
	const copied = tab?.beginCopy();
	const now = new Date();
	const projects = chosen === 'all' ? undefined : [chosen as ProjectId];
	const answer = await run(m.workspace_backup_working_reading(), (watch) =>
		createBackup({ storage: from, projects, now, ...watch }),
	);
	if (answer?.status === 'refused') problem = answer.reason;
	if (answer?.status !== 'created') return;
	const fileName = backupFileName(now);
	startDownload(answer.file, fileName);
	const complete = !projects && answer.leftOut.length + answer.projectsLeftOut + answer.unsavedTexts === 0;
	if (complete) copied?.();
	onbackedup?.({ at: now.getTime(), complete });
	await goTo({ name: 'started', fileName, backup: answer });
}

/** Empties the field, so that choosing the same file again counts as a choice. */
function takeFiles({ currentTarget }: { currentTarget: HTMLInputElement }): File[] {
	const files = Array.from(currentTarget.files ?? []);
	currentTarget.value = '';
	return files;
}

async function choose([file]: File[]) {
	if (!file) return;
	const answer = await run(m.workspace_backup_working_checking(), (watch) =>
		openBackup(file, { ...watch, ...(isTab ? { limits: TAB_BACKUP_LIMITS } : {}) }),
	);
	if (answer?.status === 'refused') problem = answer.problem;
	if (answer?.status !== 'opened') return;
	added = {};
	await goTo({ name: 'found', backup: answer.backup });
}

/** Nobody could edit in the new tab workspace yet, so everything in it is still in the files it came from. */
function handOver(tab: TabWorkspace) {
	tab.beginCopy()();
	onopenedintab(tab);
}

async function add({ project }: BackedUpProject, separateAs?: string) {
	const newTab = place ? null : createTabWorkspace();
	const target = storage ?? newTab?.storage;
	if (!target) return;
	const answer = await run(m.workspace_backup_working_adding(), (watch) =>
		restoreFromBackup({ project, storage: target, separateAs, ...watch }),
	);
	if (answer?.status === 'restored') {
		added[project.id] = 'added';
		if (newTab) handOver(newTab);
		onprojectadded?.();
		return;
	}
	if (answer?.status !== 'refused') return;
	if (answer.reason === 'identity-taken') added[project.id] = 'taken';
	else problem = answer.stored === 'unknown' ? 'unknown' : answer.reason;
}

async function openFiles(files: File[]) {
	if (files.length === 0 || place?.kind === 'folder') return;
	const tab = place?.tab ?? createTabWorkspace();
	const project = newProjectId();
	const outcome = await run(m.workspace_backup_working_adding(), async () => {
		const created = await tab.storage.createProject({ id: project, name: m.workspace_backup_files_project() });
		return created.status === 'done'
			? importFiles(
					tab.storage,
					project,
					files.map((file) => ({ file, path: file.name })),
				)
			: created;
	});
	if (!outcome) return;
	if ('status' in outcome) {
		problem = outcome.reason;
		return;
	}
	if (!place && outcome.imported.length > 0) handOver(tab);
	onprojectadded?.();
	await goTo({ name: 'files', outcome });
}

const dated = (at: Date) => formatDate(at, locale, { dateStyle: 'medium', timeStyle: 'short' });
</script>

{#snippet back()}
	<div class="actions">
		<Button variant="outline" disabled={work !== null} onclick={() => goTo({ name: 'start' })}>{m.workspace_backup_back()}</Button>
	</div>
{/snippet}

{#snippet names(list: readonly string[])}
	<ul class="names">
		{#each list as name, at (at)}<li>{name}</li>{/each}
	</ul>
{/snippet}

<Dialog bind:open title={m.workspace_backup_title()} description={m.workspace_backup_intro()} class="max-w-xl">
	<div class="steps" bind:this={content} tabindex="-1">
		{#if step.name === 'start'}
			{#if isTab}
				<Alert variant="warning" title={m.workspace_backup_tab_title()} description={m.workspace_backup_tab_text()} />
			{/if}
			{#if place}
				<section>
					<h3>{m.workspace_backup_save_heading()}</h3>
					<p>{m.workspace_backup_save_text()}</p>
					{#if !isTab}<p>{m.workspace_backup_save_history()}</p>{/if}
					{#if storage}
					<ProjectSelect
						{storage}
						bind:value={chosen}
						label={m.workspace_backup_what()}
						allLabel={m.workspace_backup_all_projects()}
						disabled={work !== null}
					/>
				{/if}
				<Button disabled={work !== null} onclick={save}>{m.workspace_backup_save()}</Button>
				</section>
			{/if}
			<section>
				<h3>{m.workspace_backup_open_heading()}</h3>
				<p>{m.workspace_backup_open_text()}</p>
				<FileInput
					label={m.workspace_backup_open()}
					accept=".zip,application/zip"
					disabled={work !== null}
					onchange={(event) => choose(takeFiles(event))}
				/>
			</section>
			{#if isTab}
				<section>
					<h3>{m.workspace_backup_files_heading()}</h3>
					<p>{m.workspace_backup_files_text()}</p>
					<FileInput
						label={m.workspace_backup_files()}
						accept={[...DOCUMENT_ENDINGS, ...PICTURE_ENDINGS].join(',')}
						multiple
						disabled={work !== null}
						onchange={(event) => openFiles(takeFiles(event))}
					/>
				</section>
			{/if}
		{:else if step.name === 'started'}
			{@const { backup, fileName } = step}
			<Alert variant="info" title={m.workspace_backup_started_title()} description={m.workspace_backup_started_text({ file: fileName })} />
			{#if backup.leftOut.length + backup.projectsLeftOut + backup.unsavedTexts + backup.unlisted > 0}
				<Alert variant="warning" title={m.workspace_backup_incomplete_title()}>
					{#if backup.leftOut.length > 0}
						<p>{m.workspace_backup_incomplete_files()}</p>
						{@render names(backup.leftOut.map(({ path }) => path))}
					{/if}
					{#if backup.projectsLeftOut > 0}<p>{m.workspace_backup_incomplete_projects({ count: backup.projectsLeftOut })}</p>{/if}
					{#if backup.unsavedTexts > 0}<p>{m.workspace_backup_incomplete_unsaved({ count: backup.unsavedTexts })}</p>{/if}
					{#if backup.unlisted > 0}<p>{m.workspace_backup_incomplete_unlisted({ count: backup.unlisted })}</p>{/if}
				</Alert>
			{/if}
			{@render back()}
		{:else if step.name === 'found'}
			{@const { backup } = step}
			<h3>{m.workspace_backup_found_heading({ date: dated(backup.createdAt) })}</h3>
			<p>{m.workspace_backup_found_text()}</p>
			{#if isTab}
				<Alert variant="warning" title={m.workspace_backup_tab_title()} description={m.workspace_backup_tab_text()} />
			{/if}
			{#if backup.projectsLeftOut > 0}<p>{m.workspace_backup_incomplete_projects({ count: backup.projectsLeftOut })}</p>{/if}
			{#if backup.projects.length === 0}<p>{m.workspace_backup_found_empty()}</p>{/if}
			<ul>
				{#each backup.projects as found (found.project.id)}
					{@const { id, name, documents, assets } = found.project}
					<li>
						<div class="project" id="backed-up-{id}">
							<strong>{name}</strong>
							<span class="note">{m.workspace_backup_found_counts({ documents: documents.length, assets: assets.length })}</span>
							{#if found.leftOut > 0}<span class="note">{m.workspace_backup_found_left_out({ count: found.leftOut })}</span>{/if}
							{#if added[id] === 'taken'}<span role="status">{m.workspace_backup_taken()}</span>{/if}
						</div>
						{#if added[id] === 'added'}
							<span role="status">{m.workspace_backup_added()}</span>
						{:else if added[id] === 'taken'}
							<Button
								size="sm"
								variant="outline"
								disabled={work !== null}
								aria-describedby="backed-up-{id}"
								onclick={() => add(found, m.workspace_backup_separate_name({ name: [...name].slice(0, 80).join('').trim(), date: dated(backup.createdAt) }))}
							>
								{m.workspace_backup_add_separate()}
							</Button>
						{:else}
							<Button size="sm" disabled={work !== null} aria-describedby="backed-up-{id}" onclick={() => add(found)}>
								{isTab ? m.workspace_backup_add_to_tab() : m.workspace_backup_add()}
							</Button>
						{/if}
					</li>
				{/each}
			</ul>
			{@render back()}
		{:else}
			{@const { imported, refused } = step.outcome}
			<p>{m.workspace_backup_files_opened({ count: imported.length })}</p>
			{#if refused.length > 0}
				<Alert variant="warning">
					<p>{m.workspace_backup_files_refused()}</p>
					{@render names(refused.map(({ name }) => name))}
				</Alert>
			{/if}
			{@render back()}
		{/if}

		{#if work}
			<div class="working">
				<Progress
					label={work.label}
					value={work.progress && work.progress.total > 0 ? (work.progress.done / work.progress.total) * 100 : undefined}
				/>
				<Button size="sm" variant="outline" onclick={() => work?.stop.abort()}>{m.workspace_backup_cancel()}</Button>
			</div>
		{/if}
		{#if problem}<Alert variant="error" description={(PROBLEM_TEXT[problem] ?? m.workspace_backup_problem_failed)()} />{/if}
		<p class="note" role="status">{work?.label ?? ''}</p>
	</div>
</Dialog>

<style>
	.steps {
		display: flex;
		flex-direction: column;
		gap: var(--spacing-4);
		font-size: var(--text-fluid-sm);
		color: var(--color-body);
	}

	.steps:focus {
		outline: none;
	}

	section,
	.project {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: var(--spacing-2);
	}

	h3 {
		margin: 0;
		font-size: var(--text-fluid-base);
		font-weight: 600;
		color: var(--color-fg);
	}

	p,
	ul {
		margin: 0;
		padding: 0;
	}

	.note {
		font-size: var(--text-fluid-xs);
		color: var(--color-muted);
	}

	li {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--spacing-2);
		padding: var(--spacing-2) 0;
	}

	.project {
		flex: 1 1 12rem;
		gap: var(--spacing-1);
		overflow-wrap: anywhere;
	}

	.names {
		max-height: 10rem;
		overflow-y: auto;
	}

	.names li {
		padding: 0;
		overflow-wrap: anywhere;
	}

	.working,
	.actions {
		display: flex;
		align-items: center;
		justify-content: flex-end;
		gap: var(--spacing-3);
	}

	.working > :global(:first-child) {
		flex: 1;
	}
</style>
