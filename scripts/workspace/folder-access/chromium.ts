import { execFileSync } from 'node:child_process';
import {
	existsSync,
	mkdirSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	renameSync,
	rmSync,
	symlinkSync,
	utimesSync,
	writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { type BrowserContext, chromium, type Page } from 'playwright';
import {
	capture,
	chooseFolder,
	chooserIsOpen,
	clickAt,
	type FolderFindings,
	pause,
	press,
	questionIsOpen,
	servePage,
	until,
	untilAnswerable,
} from './desktop.ts';

const EXECUTABLE = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE ?? '/opt/pw-browsers/chromium';
const RETURNING_VISIT = { thisTime: [285, 268], everyVisit: [285, 314], deny: [285, 361] } as const;
const FILE_ACCESS_ICON = [706, 62] as const;
const REMOVE_ACCESS = [598, 194] as const;

async function openProbe(here: string, port: number, shots?: string) {
	const home = mkdtempSync(join(tmpdir(), 'folder-access-'));
	for (const folder of [
		'work',
		'other',
		'.ssh',
		'Documents/notes',
		'Documents/plans',
		'Downloads',
		'.config',
		'profile',
	]) {
		mkdirSync(join(home, folder), { recursive: true });
	}
	writeFileSync(join(home, '.config/user-dirs.dirs'), 'XDG_DOCUMENTS_DIR="$HOME/Documents"\n');
	const site = await servePage(here, port);
	const origin = `http://localhost:${port}/`;
	const profile = join(home, 'profile');
	let context: BrowserContext;
	let page: Page;

	// Playwright evaluates code as a user gesture, so an on-load action has to finish before the first evaluation.
	const open = async (address: string) => {
		const ready = page.waitForEvent('console', (message) => message.text() === 'probe ready');
		await page.goto(address);
		await ready;
	};
	const start = async (address = origin) => {
		context = await chromium.launchPersistentContext(profile, {
			executablePath: EXECUTABLE,
			headless: false,
			viewport: null,
			ignoreDefaultArgs: ['--enable-automation'],
			args: [
				'--no-sandbox',
				'--window-size=1000,700',
				'--window-position=0,0',
				`--host-resolver-rules=MAP plain.test 127.0.0.1`,
			],
			env: { ...(process.env as Record<string, string>), HOME: home, LANG: 'C.UTF-8', CHROMIUM_KEEP_HOME: '1' },
		});
		page = context.pages()[0];
		await open(address);
	};
	await start();

	const act = async (action: string) => {
		await page.evaluate((name) => {
			const { probe } = globalThis as unknown as { probe: Record<string, unknown> };
			probe.action = name;
			probe.outcome = null;
		}, action);
		await page.click('#act', { noWaitAfter: true });
	};
	const outcome = () => until('the page to answer', () => page.evaluate('probe.outcome'));

	return {
		home,
		origin,
		port,
		get page() {
			return page;
		},
		open,
		act,
		outcome,
		run: (code: string) => page.evaluate(`probe.attempt(async () => { ${code} })`),
		shoot: (name: string) => shots && capture(join(shots, `${name}.png`)),
		pickAndAllow: async (path: string, action = 'pick-readwrite') => {
			await act(action);
			await chooseFolder(path);
			press('Tab', 'Return');
			const answer = (await outcome()) as { value?: { name: string } };
			if (answer.value && answer.value.name !== basename(path)) {
				throw new Error(`Chose ${answer.value.name} instead of ${path}`);
			}
			return answer;
		},
		restart: async (address?: string) => {
			await context.close();
			await start(address);
		},
		kill: async () => {
			for (const id of readdirSync('/proc').filter((name) => /^\d+$/.test(name))) {
				const command = existsSync(`/proc/${id}/cmdline`) ? readFileSync(`/proc/${id}/cmdline`, 'utf8') : '';
				if (command.includes(`--user-data-dir=${profile}`)) execFileSync('kill', ['-9', id]);
			}
			await pause(500);
			await start();
		},
		close: async () => {
			await context.close();
			site.close();
			rmSync(home, { recursive: true, force: true });
		},
	};
}

type Probe = Awaited<ReturnType<typeof openProbe>>;

async function answerFor(probe: Probe, name: string, path: string) {
	await probe.act('pick-readwrite');
	await chooseFolder(path);
	probe.shoot(`place-${name}`);
	press('Return');
	await pause(700);
	const refusedByBrowser = chooserIsOpen();
	if (refusedByBrowser) press('Escape');
	return { refusedByBrowser, page: await probe.outcome() };
}

export async function permissions(here: string, shots?: string): Promise<FolderFindings> {
	const probe = await openProbe(here, 4591, shots);
	const findings: FolderFindings = {};
	try {
		findings.surface = await probe.run('return probe.surface()');
		await probe.open(`http://plain.test:${probe.port}/`);
		findings.insecureOrigin = await probe.run('return probe.surface()');
		await probe.open(`${probe.origin}?on-load=pick-readwrite`);
		findings.pickWithoutGesture = await probe.outcome();

		await probe.act('pick-readwrite');
		await until('the folder chooser', chooserIsOpen);
		await pause(300);
		press('Escape');
		findings.chooserCancelled = await probe.outcome();

		await probe.act('pick-readwrite');
		await chooseFolder(join(probe.home, 'work'));
		probe.shoot('edit-prompt');
		press('Return');
		findings.editDenied = await probe.outcome();

		const places = { home: probe.home, ssh: join(probe.home, '.ssh'), documents: join(probe.home, 'Documents') };
		const others = {
			documentsChild: join(probe.home, 'Documents/notes'),
			downloads: join(probe.home, 'Downloads'),
			etc: '/etc',
			root: '/',
		};
		const sensitive: FolderFindings = {};
		for (const [name, path] of Object.entries({ ...places, ...others }))
			sensitive[name] = await answerFor(probe, name, path);
		findings.places = sensitive;

		findings.picked = await probe.pickAndAllow(join(probe.home, 'work'));
		await probe.run('return probe.remember(probe.folder)');

		clickAt(...FILE_ACCESS_ICON);
		await pause(700);
		probe.shoot('access-in-use');
		press('Escape');

		await probe.page.reload();
		findings.afterReload = await probe.run('return probe.permission(await probe.recall())');

		await probe.restart(`${probe.origin}?on-load=request`);
		findings.afterRestart = await probe.run('return probe.permission(await probe.recall())');
		findings.requestWithoutGesture = await probe.outcome();
		await probe.act('request');
		await pause(1500);
		probe.shoot('returning-visit');
		clickAt(...RETURNING_VISIT.deny);
		findings.returningDenied = await probe.outcome();
		await probe.act('request');
		await untilAnswerable();
		probe.shoot('asked-again-after-denial');
		press('Tab', 'Return');
		findings.askedAgainAfterDenial = await probe.outcome();
		await probe.restart();
		await probe.act('request');
		await pause(1500);
		clickAt(...RETURNING_VISIT.everyVisit);
		findings.returningEveryVisit = await probe.outcome();

		await probe.restart();
		findings.afterRestartWithEveryVisit = await probe.run('return probe.permission(await probe.recall())');
		findings.writeWithoutPrompt = await probe.run(
			"return probe.writeText(await probe.recall(), 'returned.txt', 'written without a prompt')",
		);
		findings.readOnlyPick = await probe.pickAndAllow(join(probe.home, 'other'), 'pick-read');
	} catch (error) {
		probe.shoot('stopped');
		throw Object.assign(error as Error, { findings });
	} finally {
		await probe.close();
	}
	return findings;
}

export async function files(here: string, shots?: string): Promise<FolderFindings> {
	const probe = await openProbe(here, 4592, shots);
	const work = join(probe.home, 'work');
	const findings: FolderFindings = {};
	const onDisk = (name: string) => readFileSync(join(work, name), 'utf8');
	try {
		await probe.pickAndAllow(work);
		await probe.run('return probe.remember(probe.folder)');
		findings.childCreation = {
			page: await probe.run(`
				const child = await probe.folder.getDirectoryHandle('notes', { create: true });
				await probe.writeText(child, 'plan.md', '# Plan');
				return probe.readText(child, 'plan.md');`),
			disk: onDisk('notes/plan.md'),
		};
		const names: FolderFindings = {};
		for (const name of [
			'../escape.txt',
			'a/b.txt',
			'..',
			'.hidden',
			'run.sh',
			'link.desktop',
			'aux.txt',
			'x.lnk',
			'ä 表.md',
		]) {
			names[name] = await probe.run(
				`await probe.writeText(probe.folder, ${JSON.stringify(name)}, 'x'); return 'written'`,
			);
		}
		findings.childNames = names;
		mkdirSync(join(work, '.git'));
		findings.gitConfig = await probe.run(
			"await probe.writeText(await probe.folder.getDirectoryHandle('.git'), 'config', 'x'); return 'written'",
		);
		writeFileSync(join(probe.home, 'other/outside.txt'), 'outside the chosen folder');
		symlinkSync(join(probe.home, 'other/outside.txt'), join(work, 'link-file'));
		symlinkSync(join(probe.home, 'other'), join(work, 'link-folder'));
		findings.symbolicLinks = {
			listed: await probe.run(
				"const seen = []; for await (const name of probe.folder.keys()) if (name.startsWith('link-')) seen.push(name); return seen",
			),
			file: await probe.run("return probe.readText(probe.folder, 'link-file')"),
			folder: await probe.run(
				"return probe.readText(await probe.folder.getDirectoryHandle('link-folder'), 'outside.txt')",
			),
		};

		await probe.run("return probe.writeText(probe.folder, 'doc.md', 'version 1')");
		await probe.run(`
			probe.stream = await (await probe.folder.getFileHandle('doc.md')).createWritable();
			await probe.stream.write('version 2');`);
		const besideWhileOpen = readdirSync(work).filter((name) => name.startsWith('doc.md'));
		const whileOpen = onDisk('doc.md');
		await probe.run('return probe.stream.close()');
		findings.commitOnClose = { besideWhileOpen, whileOpen, afterClose: onDisk('doc.md') };

		findings.secondWriter = {
			shared: await probe.run(`
				const file = await probe.folder.getFileHandle('doc.md');
				const first = await file.createWritable();
				const second = await file.createWritable();
				await first.write('first'); await second.write('second');
				await second.close(); await first.close();
				return probe.readText(probe.folder, 'doc.md');`),
			exclusive: await probe.run(`
				const file = await probe.folder.getFileHandle('doc.md');
				const first = await file.createWritable({ mode: 'exclusive' });
				try { await file.createWritable({ mode: 'exclusive' }); return 'both opened'; }
				finally { await first.abort(); }`),
		};

		await probe.run("return probe.writeText(probe.folder, 'doc.md', 'version 2')");
		await probe.run("probe.snapshot = await (await probe.folder.getFileHandle('doc.md')).getFile()");
		writeFileSync(join(work, 'doc.md'), 'changed by another program');
		utimesSync(join(work, 'doc.md'), new Date(), new Date(Date.now() + 5000));
		findings.changedOutside = {
			earlierSnapshot: await probe.run('return probe.snapshot.text()'),
			modifiedTimeMoved: await probe.run(
				"return (await (await probe.folder.getFileHandle('doc.md')).getFile()).lastModified !== probe.snapshot.lastModified",
			),
			writeStillAccepted: await probe.run(
				"await probe.writeText(probe.folder, 'doc.md', 'version 3'); return probe.readText(probe.folder, 'doc.md')",
			),
		};
		findings.moveAndRemove = {
			moveFile: await probe.run(`
				await (await probe.folder.getFileHandle('returned.md', { create: true })).move('renamed.md');
				return 'moved';`),
			moveFolder: await probe.run(
				"await (await probe.folder.getDirectoryHandle('notes')).move('moved'); return 'moved'",
			),
			remove: await probe.run("await probe.folder.removeEntry('renamed.md'); return 'removed'"),
		};

		await probe.run(`
			probe.stream = await (await probe.folder.getFileHandle('doc.md')).createWritable();
			await probe.stream.write('never finished');`);
		await probe.kill();
		findings.browserKilledWhileWriting = {
			document: onDisk('doc.md'),
			left: readdirSync(work).filter((name) => name.startsWith('doc.md')),
		};

		await probe.act('request');
		await pause(1500);
		probe.shoot('after-crash');
		const returningPrompt = !questionIsOpen();
		if (returningPrompt) clickAt(...RETURNING_VISIT.thisTime);
		else press('Tab', 'Return');
		findings.reconnectAfterCrash = { returningPrompt, page: await probe.outcome() };
		renameSync(work, `${work}-moved`);
		findings.folderMovedAway = {
			permission: await probe.run('return probe.permission(probe.folder)'),
			read: await probe.run("return probe.readText(probe.folder, 'doc.md')"),
			create: await probe.run("return probe.writeText(probe.folder, 'new.md', 'x')"),
		};
		mkdirSync(work);
		writeFileSync(join(work, 'doc.md'), 'a different folder at the same path');
		findings.otherFolderAtSamePath = await probe.run("return probe.readText(probe.folder, 'doc.md')");
		rmSync(work, { recursive: true });
		renameSync(`${work}-moved`, work);

		await probe.run('probe.held = await probe.folder.getFileHandle("doc.md")');
		clickAt(...FILE_ACCESS_ICON);
		await pause(700);
		probe.shoot('revoke');
		clickAt(...REMOVE_ACCESS);
		await pause(500);
		findings.revokedByUser = {
			permission: await probe.run('return probe.permission(probe.folder)'),
			read: await probe.run('return (await probe.held.getFile()).text()'),
			write: await probe.run("return probe.writeText(probe.folder, 'doc.md', 'x')"),
			disk: onDisk('doc.md'),
		};

		const session = await probe.page.context().newCDPSession(probe.page);
		await session.send('Storage.clearDataForOrigin', { origin: probe.origin.slice(0, -1), storageTypes: 'all' });
		await probe.page.reload();
		const handleLeft = await probe.run('return (await probe.recall()) !== undefined');
		await probe.pickAndAllow(work);
		findings.siteDataCleared = {
			handleLeft,
			disk: onDisk('doc.md'),
			readAfterPickingAgain: await probe.run("return probe.readText(probe.folder, 'doc.md')"),
		};
	} catch (error) {
		probe.shoot('stopped');
		throw Object.assign(error as Error, { findings });
	} finally {
		await probe.close();
	}
	return findings;
}
