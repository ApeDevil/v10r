<!--
@component
Copies one project to another folder or to the example service, or back from there. It shows what the copy will hold before
anything is written, and offers to work in the copy only after every file in it was compared.
-->
<script lang="ts">
import { tick } from 'svelte';
import { Alert } from '#lib/components/composites/alert/index.ts';
import { Button } from '#lib/components/primitives/button/index.ts';
import { Progress } from '#lib/components/primitives/progress/index.ts';
import { RadioGroup } from '#lib/components/primitives/radio-group/index.ts';
import { byteText } from '#lib/i18n/byte-text.ts';
import { formatDate } from '#lib/i18n/index.ts';
import * as m from '#lib/paraglide/messages.js';
import type { ExampleService } from '#lib/workspace/example-service.ts';
import { canWorkInFolder, type FolderConnection } from '#lib/workspace/folder-connection.ts';
import type { ProjectId } from '#lib/workspace/identity.ts';
import {
	consentToTransfer,
	type PreparedTransfer,
	prepareTransfer,
	type TransferDestination,
	type TransferOutcome,
	type TransferProgress,
	type TransferRefusalReason,
	type TransferRequest,
	type TransferSource,
	type TransferWatch,
	UNKNOWN_DISK_SPACE,
} from '#lib/workspace/project-transfer.ts';
import type { WorkspaceStorage } from '#lib/workspace/storage.ts';
import type { WorkspaceSession } from '#lib/workspace/workspace-session.ts';
import ProjectSelect from './ProjectSelect.svelte';
import WorkspaceSetupDialog from './WorkspaceSetupDialog.svelte';

interface Props {
	session: Pick<WorkspaceSession, 'unsaved' | 'saveAll' | 'refresh'>;
	/** Where the open workspace is, with its name. */
	here: { name: string; storage: WorkspaceStorage };
	/** Left out where only folders are offered. */
	service?: ExampleService;
	locale: string;
	/** Something was copied into or out of the example service. */
	onservicechanged?: () => void;
	/** The person wants to work in the folder that now holds the compared copy. */
	onswitch?: (connection: FolderConnection) => void;
	onback: () => void;
}

let { session, here, service, locale, onservicechanged, onswitch, onback }: Props = $props();

type Direction = 'to-folder' | 'to-service' | 'from-service';
type Problem = TransferRefusalReason | 'same-workspace' | 'unsaved';
type Step =
	| { name: 'choose' }
	| { name: 'taken'; request: TransferRequest; projectName: string; connection: FolderConnection | null }
	| { name: 'agree'; prepared: PreparedTransfer; connection: FolderConnection | null }
	| { name: 'end'; outcome: TransferOutcome; connection: FolderConnection | null };

const PROBLEM_TEXT: Partial<Record<Problem, () => string>> = {
	'same-workspace': m.workspace_controls_transfer_same,
	unsaved: m.workspace_controls_transfer_unsaved,
	'identity-taken': m.workspace_controls_transfer_taken,
	'allowance-exhausted': m.workspace_controls_transfer_no_room,
	'allowance-unknown': m.workspace_controls_transfer_room_unknown,
	'no-space': m.workspace_backup_problem_no_space,
	'too-large': m.workspace_backup_problem_too_large,
	'access-lost': m.workspace_backup_problem_access_lost,
	'newer-format': m.workspace_setup_problem_newer_format,
};
const STEP_TEXT: Record<TransferProgress['step'], () => string> = {
	reading: m.workspace_controls_transfer_reading,
	copying: m.workspace_controls_transfer_copying,
	checking: m.workspace_controls_transfer_checking,
};
const problemText = (problem: Problem) => (PROBLEM_TEXT[problem] ?? m.workspace_backup_problem_failed)();

const folders = canWorkInFolder();
let direction = $state<Direction>(folders ? 'to-folder' : 'to-service');
let project = $state('');
let step = $state.raw<Step>({ name: 'choose' });
let problem = $state<Problem | null>(null);
let work = $state.raw<{ progress: TransferProgress; stop: AbortController } | null>(null);
let folderOpen = $state(false);
let content = $state<HTMLElement>();

const source = $derived((direction === 'from-service' && service?.storage) || here.storage);

$effect(() => () => work?.stop.abort());

async function goTo(next: Step) {
	step = next;
	await tick();
	content?.focus();
}

async function run<T>(job: (watch: TransferWatch) => Promise<T>): Promise<T | null> {
	const stop = new AbortController();
	problem = null;
	work = { progress: { step: 'reading', done: 0, total: 0 }, stop };
	try {
		return await job({
			signal: stop.signal,
			onProgress: (progress) => {
				if (work?.stop === stop) work = { progress, stop };
			},
		});
	} catch {
		problem = 'failed';
		return null;
	} finally {
		if (work?.stop === stop) work = null;
	}
}

type Place = TransferSource & TransferDestination;

const onDevice = (name: string, storage: WorkspaceStorage): Place => ({
	kind: 'device',
	name,
	storage,
	allowances: async () => UNKNOWN_DISK_SPACE,
});

const inService = (service: ExampleService): Place => ({
	kind: 'service',
	name: m.workspace_controls_example_service(),
	storage: service.storage,
	allowances: service.usage,
});

async function prepare(request: TransferRequest, connection: FolderConnection | null) {
	const prepared = await run((watch) => prepareTransfer(request, watch));
	if (prepared?.status === 'prepared') return goTo({ name: 'agree', prepared, connection });
	if (prepared?.status !== 'refused') return;
	if (prepared.reason !== 'identity-taken') {
		problem = prepared.reason;
		return;
	}
	const opened = await request.from.storage.openProject(request.project);
	const projectName = opened.status === 'done' ? opened.value.name : '';
	await goTo({ name: 'taken', request, projectName, connection });
}

/** Only saved text is copied, so typed text is saved first. */
async function begin(to: () => TransferDestination, connection: FolderConnection | null = null) {
	if (direction !== 'from-service') {
		await session.saveAll();
		if (session.unsaved.length > 0) {
			problem = 'unsaved';
			return;
		}
	}
	const from = direction === 'from-service' && service ? inService(service) : onDevice(here.name, here.storage);
	await prepare({ project: project as ProjectId, from, to: to() }, connection);
}

function look() {
	problem = null;
	if (direction === 'to-folder') folderOpen = true;
	else if (service)
		void begin(direction === 'to-service' ? () => inService(service) : () => onDevice(here.name, here.storage));
}

function takeFolder(connection: FolderConnection) {
	folderOpen = false;
	if (connection.workspace === here.storage.workspace) problem = 'same-workspace';
	else void begin(() => onDevice(connection.name, connection.storage), connection);
}

function copyBeside({ request, projectName, connection }: Extract<Step, { name: 'taken' }>) {
	const name = [...projectName].slice(0, 80).join('').trim();
	const date = formatDate(new Date(), locale, { dateStyle: 'medium', timeStyle: 'short' });
	void prepare({ ...request, separateAs: m.workspace_backup_separate_name({ name, date }) }, connection);
}

async function copy({ prepared, connection }: Extract<Step, { name: 'agree' }>) {
	const outcome = await run((watch) => prepared.run(consentToTransfer(prepared.disclosure), watch));
	onservicechanged?.();
	if (direction === 'from-service') void session.refresh();
	if (outcome) await goTo({ name: 'end', outcome, connection });
}

function outcomeText(outcome: TransferOutcome): string {
	if (outcome.status === 'verified') return m.workspace_controls_transfer_verified();
	if (outcome.copy === 'unknown') return m.workspace_backup_problem_unknown();
	if (outcome.copy === 'there') return m.workspace_controls_transfer_not_equal();
	if (outcome.status === 'source-changed') return m.workspace_controls_transfer_changed();
	if (outcome.status === 'refused') return problemText(outcome.reason);
	return m.workspace_controls_transfer_stopped();
}
</script>

<div class="transfer" bind:this={content} tabindex="-1">
	<h3>{m.workspace_controls_transfer_heading()}</h3>
	{#if step.name === 'choose'}
		<p>{m.workspace_controls_transfer_text()}</p>
		{#if service}
			<RadioGroup
				legend={m.workspace_controls_transfer_where()}
				bind:value={direction}
				disabled={work !== null}
				options={[
					{ value: 'to-folder', label: m.workspace_controls_transfer_to_folder(), description: folders ? undefined : m.workspace_setup_unsupported_text(), disabled: !folders },
					{ value: 'to-service', label: m.workspace_controls_transfer_to_service(), description: m.workspace_controls_service_text() },
					{ value: 'from-service', label: m.workspace_controls_transfer_from_service() },
				]}
			/>
		{:else}
			<p>{m.workspace_controls_transfer_to_folder()}</p>
		{/if}
		{#key source}<ProjectSelect storage={source} bind:value={project} label={m.workspace_local_project()} disabled={work !== null} />{/key}
		<div class="actions">
			<Button variant="outline" onclick={onback}>{m.workspace_setup_back()}</Button>
			<Button disabled={work !== null || !project} onclick={look}>
				{direction === 'to-folder' ? m.workspace_setup_choose() : m.workspace_controls_transfer_look()}
			</Button>
		</div>
	{:else if step.name === 'taken'}
		{@const taken = step}
		<p>{m.workspace_controls_transfer_taken()}</p>
		<div class="actions">
			<Button variant="outline" disabled={work !== null} onclick={() => goTo({ name: 'choose' })}>{m.workspace_setup_back()}</Button>
			<Button disabled={work !== null} onclick={() => copyBeside(taken)}>{m.workspace_controls_transfer_beside()}</Button>
		</div>
	{:else if step.name === 'agree'}
		{@const agreed = step}
		{@const { from, to, documents, assets, bytes, room, earlierRevisions, filesNotCopied, unlisted, unsavedTexts, brokenLinks, alreadyThere } = step.prepared.disclosure}
		<p><strong>{m.workspace_controls_transfer_summary({ project: to.projectName, from: from.name, to: to.name })}</strong></p>
		{#if to.kind === 'service'}<p>{m.workspace_controls_service_text()}</p>{/if}
		<ul data-testid="transfer-disclosure">
			<li>{m.workspace_backup_found_counts({ documents: documents.length, assets: assets.length })} {byteText(bytes, locale)}</li>
			<li>{m.workspace_controls_transfer_earlier({ copied: earlierRevisions.copied, left: earlierRevisions.notCopied })}</li>
			<li>
				{room.state === 'within' ? m.workspace_controls_transfer_room({ size: byteText(room.remaining, locale) }) : m.workspace_controls_transfer_room_unmetered()}
			</li>
			{#if filesNotCopied.length > 0}
				<li>
					{m.workspace_controls_transfer_files_left()}
					<ul class="names">{#each filesNotCopied as { id, path } (id)}<li>{path}</li>{/each}</ul>
				</li>
			{/if}
			{#if unlisted > 0}<li>{m.workspace_controls_transfer_unlisted({ count: unlisted })}</li>{/if}
			{#if unsavedTexts > 0}<li>{m.workspace_controls_transfer_unsaved_left({ count: unsavedTexts })}</li>{/if}
			{#if brokenLinks.length > 0}<li>{m.workspace_controls_transfer_links({ count: brokenLinks.length })}</li>{/if}
			<li>{alreadyThere ? m.workspace_controls_transfer_already() : m.workspace_controls_transfer_original()}</li>
		</ul>
		<div class="actions">
			<Button variant="outline" disabled={work !== null} onclick={() => goTo({ name: 'choose' })}>{m.workspace_backup_cancel()}</Button>
			<Button disabled={work !== null} onclick={() => copy(agreed)}>{m.workspace_controls_transfer_copy()}</Button>
		</div>
	{:else}
		{@const { outcome, connection } = step}
		<Alert variant={outcome.status === 'verified' ? 'success' : 'warning'} description={outcomeText(outcome)} />
		<div class="actions">
			<Button variant="outline" onclick={onback}>{m.workspace_setup_done()}</Button>
			{#if outcome.status === 'verified' && connection && onswitch}
				<Button onclick={() => onswitch(connection)}>{m.workspace_controls_transfer_switch({ folder: connection.name })}</Button>
			{/if}
		</div>
	{/if}

	{#if work}
		{@const { progress, stop } = work}
		<div class="working">
			<Progress label={STEP_TEXT[progress.step]()} value={progress.total > 0 ? (progress.done / progress.total) * 100 : undefined} />
			<Button size="sm" variant="outline" onclick={() => stop.abort()}>{m.workspace_backup_cancel()}</Button>
		</div>
	{/if}
	{#if problem}<Alert variant="error" description={problemText(problem)} />{/if}
	<p class="note" role="status">{work ? STEP_TEXT[work.progress.step]() : ''}</p>
</div>

<WorkspaceSetupDialog bind:open={folderOpen} {locale} onconnected={takeFolder} />

<style>
	.transfer {
		display: flex;
		flex-direction: column;
		gap: var(--spacing-4);
	}

	.transfer:focus {
		outline: none;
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
		overflow-wrap: anywhere;
	}

	ul {
		padding: 0 0 0 var(--spacing-4);
		list-style: disc;
	}

	.names {
		max-height: 10rem;
		overflow-y: auto;
	}

	.note {
		font-size: var(--text-fluid-xs);
		color: var(--color-muted);
	}

	.actions,
	.working {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: flex-end;
		gap: var(--spacing-3);
	}

	.working > :global(:first-child) {
		flex: 1;
	}
</style>
