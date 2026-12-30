import { describe, expect, it, vi } from 'vitest';
import { createBackup } from './create-backup.ts';
import { type DocumentId, newProjectId } from './identity.ts';
import { documentFile, importFiles } from './loose-files.ts';
import { backupFileName } from './start-download.ts';
import { accepted, refusalOf } from './storage-answers.fixture.ts';
import { createTabWorkspace } from './tab-workspace.ts';

async function withProject(maxBytes?: number) {
	const tab = createTabWorkspace(maxBytes);
	const project = newProjectId();
	accepted(await tab.storage.createProject({ id: project, name: 'Opened files' }));
	return { tab, project };
}
const importInto = async (files: File[]) => {
	const { tab, project } = await withProject();
	return {
		tab,
		project,
		...(await importFiles(
			tab.storage,
			project,
			files.map((file) => ({ file, path: file.name })),
		)),
	};
};

describe('a workspace in one tab', () => {
	it('never claims to have saved, and starts with nothing to lose', () => {
		const tab = createTabWorkspace();
		expect(tab.storage.capabilities.lasting).toBe('tab');
		expect(tab.hasUncopiedChanges).toBe(false);
	});

	it('has something to lose until a download that includes it has started', async () => {
		const { tab, project } = await withProject();
		const changed = vi.fn();
		const stop = tab.watch(changed);
		expect(tab.hasUncopiedChanges).toBe(true);
		const downloadStarted = tab.beginCopy();
		expect((await createBackup({ storage: tab.storage })).status).toBe('created');
		expect(tab.hasUncopiedChanges).toBe(true);
		accepted(await tab.storage.renameProject(project, 'Changed while reading'));
		downloadStarted();
		expect(tab.hasUncopiedChanges).toBe(true);
		tab.beginCopy()();
		expect(tab.hasUncopiedChanges).toBe(false);
		expect(changed).toHaveBeenCalled();
		stop();
		changed.mockClear();
		accepted(await tab.storage.renameProject(project, 'Again'));
		expect(changed).not.toHaveBeenCalled();
		expect(tab.hasUncopiedChanges).toBe(true);
	});

	it('refuses growth over its limit and keeps what is there', async () => {
		const { tab, project } = await withProject(2000);
		const { imported, refused } = await importFiles(tab.storage, project, [
			{ file: new File(['small'], 'small.md'), path: 'small.md' },
			{ file: new File(['x'.repeat(3000)], 'large.md'), path: 'large.md' },
		]);
		expect(refused).toEqual([{ name: 'large.md', reason: 'no-space' }]);
		expect(accepted(await tab.storage.readDocument({ project, document: imported[0].id as DocumentId })).content).toBe(
			'small',
		);
	});
});

describe('single documents', () => {
	it('come in and go out as the same bytes under the same name', async () => {
		const bytes = new TextEncoder().encode('\uFEFFline\r\nGrüße');
		const { tab, project, imported } = await importInto([new File([bytes], 'Gru\u0308ße.md')]);
		expect(imported.map(({ path }) => path)).toEqual(['Grüße.md']);
		const file = accepted(await documentFile(tab.storage, { project, document: imported[0].id as DocumentId }));
		expect(file.name).toBe('Grüße.md');
		expect(new Uint8Array(await file.arrayBuffer())).toEqual(bytes);
	});

	it('are refused one by one, each with its reason', async () => {
		const { tab, imported, refused } = await importInto([
			new File(['1'], 'a.md'),
			new File(['2'], 'A.md'),
			new File(['3'], 'program.exe'),
			new File(['4'], '.hidden.md'),
			new File([new Uint8Array([0xff, 0xfe])], 'other-encoding.txt'),
		]);
		expect(imported).toHaveLength(1);
		expect(refused.map(({ reason }) => reason)).toEqual([
			'path-taken',
			'invalid-path',
			'invalid-path',
			'invalid-content',
		]);
		expect(
			refusalOf(await documentFile(tab.storage, { project: newProjectId(), document: imported[0].id as DocumentId })),
		).toBe('missing');
	});
});

it('names a backup by its time only', () => {
	expect(backupFileName(new Date(2026, 0, 5, 9, 7))).toBe('workspace-backup-2026-01-05-0907.zip');
});
