import { spawnSync } from 'node:child_process';
import { chmodSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { getManifest } from './manifest';

const TEMPLATES = 'docs/blueprint/open-source/templates';
const LABELS_THAT_START_NOTHING = ['bug', 'question', 'proposal'];

interface IssueForm {
	name: string;
	description: string;
	labels: string[];
	body: { type: string; id?: string }[];
}

interface Workflow {
	permissions: Record<string, string>;
	jobs: Record<string, { steps: { name: string; run: string }[] }>;
}

const readTemplate = (file: string) => readFileSync(join(TEMPLATES, file), 'utf8');
const files = readdirSync(TEMPLATES);
const forms = files.filter((file) => file.startsWith('issue-form-'));

describe('open-source templates', () => {
	it('offer a form for a bug, a question and a proposal goal', () => {
		expect(forms).toEqual(['issue-form-bug.yml', 'issue-form-proposal-goal.yml', 'issue-form-question.yml']);
	});

	it.each(forms)('%s sets one label, and it starts nothing', (file) => {
		const form: IssueForm = parse(readTemplate(file));
		expect(form.name.length).toBeGreaterThan(3);
		expect(form.description).toBeTruthy();
		expect(form.body.some(({ type }) => type !== 'markdown')).toBe(true);
		expect(form.labels).toHaveLength(1);
		expect(LABELS_THAT_START_NOTHING).toContain(form.labels[0]);
	});

	it('get no page on the site', () => {
		const sources = getManifest().blueprint.map(({ sourcePath }) => sourcePath);
		expect(sources).toContain('docs/blueprint/open-source/community.md');
		expect(sources.filter((path) => path.startsWith(TEMPLATES))).toEqual([]);
	});
});

describe('the workflow that starts an agent', () => {
	const workflow: Workflow = parse(readTemplate('start-agent-workflow.yml'));
	const [check, lock, start] = workflow.jobs['start-agent'].steps;
	let bin: string;

	beforeAll(() => {
		bin = mkdtempSync(join(tmpdir(), 'start-agent-'));
		const gh = join(bin, 'gh');
		writeFileSync(
			gh,
			'#!/bin/sh\ncase "$2" in\n*/maintainer/permission) echo admin ;;\n*/writer/permission) echo write ;;\n*/triager/permission) echo read ;;\n*/stranger/permission) echo none ;;\n*) exit 1 ;;\nesac\n',
		);
		chmodSync(gh, 0o755);
	});

	afterAll(() => rmSync(bin, { recursive: true, force: true }));

	const exitCode = (sender: string, author: string) =>
		spawnSync('bash', ['-e', '-c', check.run], {
			env: { PATH: `${bin}:${process.env.PATH}`, REPO: 'owner/project', SENDER: sender, AUTHOR: author },
		}).status;

	it('goes on when both sender and author may write', () => {
		expect(exitCode('maintainer', 'maintainer')).toBe(0);
		expect(exitCode('writer', 'maintainer')).toBe(0);
	});

	it.each([
		['triager', 'maintainer'],
		['stranger', 'maintainer'],
		['maintainer', 'stranger'],
		['maintainer', 'unreachable'],
		['', 'maintainer'],
	])('stops for sender "%s" and author "%s"', (sender, author) => {
		expect(exitCode(sender, author)).toBe(1);
	});

	it('checks first, locks second and starts last, with no event text inside a script', () => {
		expect(lock.run).toContain('/lock');
		expect(start.name).toBe('Start the agent');
		for (const { run } of [check, lock, start]) expect(run).not.toContain('${{');
		expect(workflow.permissions).toEqual({ issues: 'write' });
	});
});
