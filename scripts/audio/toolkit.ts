import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
	createReadStream,
	existsSync,
	mkdirSync,
	readFileSync,
	renameSync,
	rmSync,
	statSync,
	writeFileSync,
} from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import sources from './sources.json' with { type: 'json' };

const HERE = import.meta.dirname;
const LOCK = join(HERE, 'requirements.lock');

export const TOOLKIT_HOME = process.env.V10R_AUDIO_HOME ?? join(homedir(), '.cache/v10r-audio');
const PYTHON_HOME = join(TOOLKIT_HOME, 'python');
export const PYTHON = join(PYTHON_HOME, 'bin/python');

export type SpokenLanguage = keyof typeof sources.voices;

export const SPOKEN_LANGUAGES = Object.keys(sources.voices) as SpokenLanguage[];

interface PublishedFile {
	path: string;
	bytes: number;
	sha256: string;
}

interface PublishedModel {
	repository: string;
	revision: string;
	files: PublishedFile[];
}

const folderOf = (model: PublishedModel) => join(TOOLKIT_HOME, 'models', model.repository, model.revision);

export const hearingModel = folderOf(sources.hearing);

export function voiceModel(language: SpokenLanguage): string {
	const voice = sources.voices[language];
	const model = voice.files.find(({ path }) => path.endsWith('.onnx'));
	if (!model) throw new Error(`sources.json names no .onnx file for ${language}.`);
	return join(folderOf(voice), model.path);
}

export const voiceName = (language: SpokenLanguage) => sources.voices[language].name;

export function missingPackages(): string[] {
	return sources.systemPackages.names.filter((name) => {
		const state = spawnSync('dpkg-query', ['--status', name], { encoding: 'utf8' });
		return !state.stdout?.includes('Status: install ok installed');
	});
}

function run(command: string, args: string[]): Promise<string> {
	return new Promise((resolve, reject) => {
		const child = spawn(command, args, { stdio: ['ignore', 'pipe', 'pipe'] });
		let stdout = '';
		let stderr = '';
		child.stdout.on('data', (chunk) => {
			stdout += chunk;
		});
		child.stderr.on('data', (chunk) => {
			stderr += chunk;
		});
		child.on('error', reject);
		child.on('close', (status) => {
			if (status === 0) resolve(stdout);
			else reject(new Error(`${command} ended with ${status}: ${(stderr || stdout).trim().slice(-1200)}`));
		});
	});
}

async function installPackages(): Promise<string> {
	const missing = missingPackages();
	if (missing.length === 0) return 'system packages: present';
	await run('apt-get', ['update', '-q']);
	await run('apt-get', ['install', '-y', '-q', '--no-install-recommends', ...missing]);
	return `system packages: installed ${missing.join(', ')}`;
}

async function installPython(): Promise<string> {
	const stamp = join(PYTHON_HOME, 'installed-lock');
	const lock = createHash('sha256').update(readFileSync(LOCK)).digest('hex');
	if (existsSync(stamp) && readFileSync(stamp, 'utf8') === lock) return 'Python packages: present';
	rmSync(PYTHON_HOME, { recursive: true, force: true });
	await run('uv', ['venv', '-q', PYTHON_HOME, '--python', sources.python]);
	await run('uv', [
		'pip',
		'install',
		'-q',
		'--python',
		PYTHON,
		'--require-hashes',
		'--only-binary',
		':all:',
		'-r',
		LOCK,
	]);
	writeFileSync(stamp, lock);
	return 'Python packages: installed';
}

async function digestOf(path: string): Promise<string> {
	const hash = createHash('sha256');
	for await (const chunk of createReadStream(path)) hash.update(chunk);
	return hash.digest('hex');
}

async function matches(path: string, file: PublishedFile): Promise<boolean> {
	return existsSync(path) && statSync(path).size === file.bytes && (await digestOf(path)) === file.sha256;
}

async function fetchFile(model: PublishedModel, file: PublishedFile): Promise<boolean> {
	const target = join(folderOf(model), file.path);
	if (await matches(target, file)) return false;
	const url = `https://huggingface.co/${model.repository}/resolve/${model.revision}/${file.path}`;
	const partial = `${target}.partial`;
	mkdirSync(dirname(target), { recursive: true });
	rmSync(partial, { force: true });
	try {
		await run('curl', ['-fsSL', '--retry', '3', '--connect-timeout', '20', '-o', partial, url]);
	} catch (error) {
		throw new Error(
			`Could not download ${url}\n${error instanceof Error ? error.message : error}\n` +
				`The session's network settings must allow: ${sources.hosts.join(', ')}`,
		);
	}
	if (!(await matches(partial, file))) {
		rmSync(partial, { force: true });
		throw new Error(`${url} does not match the size and SHA-256 recorded in sources.json; it was deleted.`);
	}
	renameSync(partial, target);
	return true;
}

async function installModel(label: string, model: PublishedModel): Promise<string> {
	const fetched = await Promise.all(model.files.map((file) => fetchFile(model, file)));
	return `${label}: ${fetched.some(Boolean) ? 'downloaded' : 'present'}, SHA-256 verified`;
}

export async function installToolkit(report: (line: string) => void): Promise<void> {
	const steps = [
		installPackages(),
		installPython(),
		installModel('transcriber', sources.hearing),
		...SPOKEN_LANGUAGES.map((language) => installModel(`voice ${language}`, sources.voices[language])),
	].map((step) => step.then(report));
	const failures = (await Promise.allSettled(steps)).flatMap((step) =>
		step.status === 'rejected' ? [step.reason instanceof Error ? step.reason.message : String(step.reason)] : [],
	);
	if (failures.length > 0) throw new Error(failures.join('\n\n'));
}
