import { execFile } from 'node:child_process';
import { cp, mkdir, mkdtemp, readdir, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, normalize, resolve } from 'node:path';
import { promisify } from 'node:util';
import { afterEach, describe, expect, it } from 'vitest';
import registry from '#patterns/registry.json' with { type: 'json' };
import { createDiskFiles } from '../../../tests/workspace-consumer/disk-files.ts';
import {
	addLine,
	backUp,
	countWords,
	countWordsRemotely,
	listNotes,
	openNotebook,
	storageOn,
} from '../../../tests/workspace-consumer/field-notes.ts';
import { openWorkspaceFolder } from './folder-connection.ts';
import { PretendDisk } from './folder-handle.fixture.ts';
import { openBackup } from './open-backup.ts';
import type { ResourceAllowance } from './resource-policy.ts';
import { accepted, refusalOf } from './storage-answers.fixture.ts';
import { describeWorkspaceStorage } from './storage-contract.fixture.ts';

const ROOT = resolve(import.meta.dirname, '../../..');
const PROGRAM = 'tests/workspace-consumer/field-notes.ts';
const folders: string[] = [];

async function newFolder() {
	const folder = await mkdtemp(join(tmpdir(), 'workspace-consumer-'));
	folders.push(folder);
	return folder;
}

afterEach(async () => {
	for (const folder of folders.splice(0)) await rm(folder, { recursive: true, force: true });
});

/** Every file the program needs, found by following its relative and `#lib` imports, and the packages it names. */
async function filesNeededBy(program: string) {
	const files = new Set<string>();
	const packages = new Set<string>();
	const follow = async (file: string): Promise<void> => {
		if (files.has(file)) return;
		files.add(file);
		for (const [, target] of (await readFile(join(ROOT, file), 'utf8')).matchAll(/from '([^']+)'/g)) {
			if (target.startsWith('.')) await follow(normalize(join(dirname(file), target)));
			else if (target.startsWith('#lib/')) await follow(target.replace('#lib/', 'src/lib/'));
			else if (!target.startsWith('node:')) packages.add(target);
		}
	};
	await follow(program);
	return { files: [...files], packages: [...packages] };
}

describeWorkspaceStorage('a folder used by a command-line program', async () => {
	const folder = await newFolder();
	const { storage } = await openNotebook(folder);
	accepted(await storage.projects());
	const empty = await newFolder();
	await cp(join(folder, 'workspace.json'), join(empty, 'workspace.json'));
	const open = () => storageOn(createDiskFiles(empty), storage.workspace);
	return { storage: open(), reopen: async () => open() };
});

describe('a program that is not the Desk', () => {
	it('runs in an empty project with only the files the catalog names', async () => {
		const { files, packages } = await filesNeededBy(PROGRAM);
		const cited = new Set(
			registry.patterns
				.filter(({ id }) => id === 'portable-workspace' || id === 'consented-remote-run')
				.flatMap(({ code }) => code.map(({ path }) => path)),
		);
		expect(files.filter((file) => !cited.has(file))).toEqual([]);
		expect(packages).toEqual(['valibot']);

		const project = await newFolder();
		for (const file of files) await cp(join(ROOT, file), join(project, file));
		await writeFile(join(project, 'package.json'), '{"type":"module","imports":{"#lib/*":"./src/lib/*"}}');
		await mkdir(join(project, 'node_modules'));
		await symlink(join(ROOT, 'node_modules/valibot'), join(project, 'node_modules/valibot'));
		const run = async (...words: string[]) => {
			const node = ['--experimental-strip-types', '--no-warnings', PROGRAM, 'notes', ...words];
			return (await promisify(execFile)('node', node, { cwd: project, env: { PATH: process.env.PATH } })).stdout.trim();
		};
		expect(await run('add', 'birds.md', 'Two', 'herons')).toBe('saved');
		expect(await run('add', 'birds.md', 'One', 'kingfisher')).toBe('saved');
		expect(await run('list')).toBe('birds.md');
		expect(await run('count')).toBe('4');
		expect(await run('backup', 'notes.zip')).toBe('complete');
		const written = join(project, 'notes/projects/Field notes/birds.md');
		expect(await readFile(written, 'utf8')).toBe('Two herons\nOne kingfisher\n');
	}, 60_000);

	it('writes what the folder storage of the browser opens', async () => {
		const folder = await newFolder();
		const notebook = await openNotebook(folder);
		expect(await addLine(notebook, 'birds.md', 'Two herons')).toBe('saved');
		const disk = new PretendDisk();
		for (const entry of await readdir(folder, { recursive: true, withFileTypes: true })) {
			const path = join(entry.parentPath, entry.name);
			if (entry.isFile()) disk.put(`Notes${path.slice(folder.length)}`, await readFile(path, 'utf8'));
		}
		const connection = await openWorkspaceFolder(disk.folder('Notes'));
		if (connection.status !== 'connected') throw new Error(connection.status);
		const [note] = await listNotes(notebook);
		const ref = { project: notebook.project, document: note.id };
		expect(accepted(await connection.storage.readDocument(ref)).content).toBe('Two herons\n');
	});

	it('leaves a folder with other files alone', async () => {
		const folder = await newFolder();
		await writeFile(join(folder, 'taxes.txt'), 'private');
		await expect(openNotebook(folder)).rejects.toThrow('not-empty');
		expect(await readdir(folder)).toEqual(['taxes.txt']);
	});

	it('does not call a line saved that another program got in the way of', async () => {
		const folder = await newFolder();
		const notebook = await openNotebook(folder);
		await addLine(notebook, 'birds.md', 'Two herons');
		const read = notebook.storage.readDocument;
		const path = join(folder, 'projects/Field notes/birds.md');
		const interrupted = {
			...notebook,
			storage: {
				...notebook.storage,
				readDocument: async (...asked: Parameters<typeof read>) => {
					const answer = await read(...asked);
					await writeFile(path, 'from another program');
					return answer;
				},
			},
		};
		expect(await addLine(interrupted, 'birds.md', 'One kingfisher')).toBe('conflict');
		expect(await readFile(path, 'utf8')).toBe('from another program');
	});

	it('follows no link out of its folder', async () => {
		const [folder, elsewhere] = [await newFolder(), await newFolder()];
		const { storage, project } = await openNotebook(folder);
		await writeFile(join(elsewhere, 'secret.md'), 'private');
		await symlink(elsewhere, join(folder, 'projects/Field notes/linked'));
		await symlink(join(elsewhere, 'secret.md'), join(folder, 'projects/Field notes/secret.md'));
		expect(await listNotes({ storage, project })).toEqual([]);
		const files = createDiskFiles(folder);
		for (const path of ['linked/secret.md', 'secret.md'])
			await expect(files.read(`projects/Field notes/${path}`, 1000)).rejects.toThrow('failed');
		await expect(files.replace('projects/Field notes/linked/new.md', new Uint8Array())).rejects.toThrow('failed');
		expect(await readdir(elsewhere)).toEqual(['secret.md']);
	});

	it('refuses once its folder is gone, and does not make it again', async () => {
		const folder = await newFolder();
		const { storage, project } = await openNotebook(folder);
		await rm(folder, { recursive: true });
		expect(refusalOf(await storage.openProject(project))).toBe('access-lost');
		await expect(readdir(folder)).rejects.toThrow('ENOENT');
	});

	it('makes a backup that opens, and never writes over a file', async () => {
		const [folder, target] = [await newFolder(), join(await newFolder(), 'notes.zip')];
		const notebook = await openNotebook(folder);
		await addLine(notebook, 'birds.md', 'Two herons');
		expect(await backUp(notebook, target)).toBe('complete');
		const opened = await openBackup(new Blob([await readFile(target)]));
		expect(opened).toMatchObject({ status: 'opened', backup: { projects: [{ project: { name: 'Field notes' } }] } });
		await expect(backUp(notebook, target)).rejects.toThrow('EEXIST');
	});
});

describe('counting words for a program that is not the Desk', () => {
	const room: ResourceAllowance = {
		resource: 'compute-seconds',
		owner: 'service',
		included: 10,
		used: 0,
		resetsAt: null,
		basis: 'example',
	};

	async function counting() {
		const notebook = await openNotebook(await newFolder());
		await addLine(notebook, 'birds.md', 'Two herons');
		const sent: string[] = [];
		const service = {
			recipient: 'Example service',
			estimate: () => [{ resource: 'compute-seconds' as const, amount: 1 }],
			send: async (request: Uint8Array) => {
				sent.push(new TextDecoder().decode(request));
				return 2;
			},
		};
		return { notebook, sent, service };
	}

	it('stays on the device, and asks before each run elsewhere', async () => {
		const { notebook, sent, service } = await counting();
		expect(await countWords(notebook)).toBe(2);
		const asked: string[] = [];
		const agrees = async ({ recipient }: { recipient: string }) => {
			asked.push(recipient);
			return asked.length > 1;
		};
		const chosen = { policy: { remote: 'ask' as const }, allowances: () => [room], service, agrees };
		expect(await countWordsRemotely(notebook, chosen)).toEqual({ status: 'declined' });
		expect(sent).toEqual([]);
		expect(await countWordsRemotely(notebook, chosen)).toEqual({ status: 'finished', value: 2 });
		expect(asked).toEqual(['Example service', 'Example service']);
		expect(sent).toHaveLength(1);
		expect(sent[0]).toContain('Two herons');
		expect(sent[0]).not.toMatch(/birds|Field notes/);
	});

	it.each([
		['the person allowed no service', { remote: 'never' as const }, [room], 'remote-not-allowed'],
		[
			'the allowance cannot be read',
			{ remote: 'ask' as const },
			[{ ...room, used: 'unknown' as const }],
			'allowance-unknown',
		],
		['the allowance is used up', { remote: 'ask' as const }, [{ ...room, used: 10 }], 'allowance-exhausted'],
	])('asks and sends nothing when %s', async (_, policy, allowances, reason) => {
		const { notebook, sent, service } = await counting();
		const agrees = async () => {
			throw new Error('asked');
		};
		const outcome = await countWordsRemotely(notebook, { policy, allowances: () => allowances, service, agrees });
		expect(outcome).toEqual({ status: 'refused', reason });
		expect(sent).toEqual([]);
	});
});
