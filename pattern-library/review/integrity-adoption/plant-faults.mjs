import { spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const here = import.meta.dirname;
const workspace = resolve(process.argv[2] ?? '.');
const only = process.argv[3];

const FAULTS = {
	'provenance-record': {
		'the claim of the form is believed': [/proposalId \? 'ai' : 'human', proposalId/, 'given.writtenBy, proposalId'],
		'the sheet is read as it is now': [
			'left join sheet_state s on s.sheet_id = p.sheet_id and s.hash = p.sheet_hash',
			'left join sheet now on now.id = p.sheet_id left join sheet_state s on s.sheet_id = now.id and s.hash = now.hash',
		],
		'evidence can be deleted': [/before update or delete on revision/, 'before update on revision'],
		'an imported text is not compared with its hash': [
			"if (sha256(text) !== hash) report(id, 'does not match its hash');\n\t\tif",
			'if',
		],
	},
	'versioned-document-session': {
		'the last writer wins': ['where id = $1 and version = $3 returning', 'where id = $1 and $3 >= 0 returning'],
		'all tabs share one draft': [`\${prefix}\${randomUUID()}`, `\${prefix}shared`],
		'an empty text is no change': ['confirmed && pending !== null', 'confirmed && pending'],
		'a success clears what was typed meanwhile': ['if (pending === sent) pending = null', 'pending = null'],
		'reload clears first': ['const before = shown;', "const before = (shown = '');"],
	},
	'derivation-key': {
		'the title is not an input': ['title, text, settingsText', 'text, settingsText'],
		'parts are joined without a border': ['title, text, settingsText', 'title + text, settingsText'],
		'settings are not sorted': ['sorted(settings)]', 'settings]'],
		'a missing key counts as fresh': ['row?.key === key', '(row?.key ?? key) === key && row'],
		'the key is computed after the work': [
			'store.put(id, { key, digest })',
			'store.put(id, { key: keyOf(documents[wanted.indexOf(document)]), digest })',
		],
	},
	'durable-step-execution': {
		'no fence': [/id = \$1 and attempts = \$2 and status = 'running'\s+and not \S+/, 'id = $1 and $2 > 0'],
		'the fence looks at the status only': [
			/id = \$1 and attempts = \$2 and status = 'running'\s+and not \S+/,
			"id = $1 and $2 > 0 and status = 'running'",
		],
		'the receipt is written after the effect': [
			'await receipt(query, await step.run({ query, input }));\n\t\t\t\t});',
			'result = await step.run({ query, input });\n\t\t\t\t});\n\t\t\t\tawait inTransaction((query) => receipt(query, result));',
			['if (step.kind ===', 'let result: unknown;\n\t\t\tif (step.kind ==='],
			['const result = await step.run', 'result = await step.run'],
		],
		'the key counts calls': [`\${id}:\${position}`, `\${id}:\${position}:\${attempts}`],
		'a worker that lost its lease reports the run as done': [
			"error instanceof LostRun ? 'running'",
			"error instanceof LostRun ? 'done'",
		],
		'the lease is not renewed': ['set seen_at = clock_timestamp() where id', 'set seen_at = seen_at where id'],
	},
	'reproducible-artifact-build': {
		'orphans are not looked for': ['if (!pages.has(path)) problems', 'if (path.length < 0) problems'],
		'a tag is good enough': ['/@sha256:[0-9a-f]{64}$/', '/./'],
		'changed sources are not compared': ["['sources', 'outputs'] as const", "['outputs'] as const"],
		'the build time is on the page': ['<!doctype html>', `<!doctype html><!-- \${new Date().toISOString()} -->`],
		'files are in folder order': ['found.flat().sort(byName)', 'found.flat().sort((a, b) => a.localeCompare(b))'],
	},
	'asset-rights-manifest': {
		'the list is checked instead of the folder': ["report(file, 'no record')", 'void file'],
		'an empty folder is fine': ['if (files.length === 0) throw', 'if (files.length < 0) throw'],
		'exemptions are not checked': ["report(file, 'stale exemption')", 'void file'],
		'share-alike needs no credit': ["license.startsWith('CC-BY')", "license.startsWith('CC-BY-4')"],
	},
};

const rows = [];
for (const [record, faults] of Object.entries(FAULTS)) {
	if (only && only !== record) continue;
	const project = mkdtempSync(join(tmpdir(), 'fault-'));
	cpSync(workspace, project, { recursive: true });
	const source = readFileSync(join(here, 'examples', `${record}.ts`), 'utf8');
	for (const [fault, [find, replace, ...more]] of Object.entries({ none: ['', ''], ...faults })) {
		let spoiled = source;
		for (const [from, to] of [[find, replace], ...more]) {
			const next = spoiled.replace(from, () => to);
			if (fault !== 'none' && next === spoiled) throw new Error(`${record}: "${fault}" no longer applies`);
			spoiled = next;
		}
		writeFileSync(join(project, 'src/index.ts'), spoiled);
		spawnSync('npx', ['tsc', '--noCheck'], { cwd: project });
		const { stdout } = spawnSync('node', [join(here, 'checks', `${record}.mjs`), project], { encoding: 'utf8' });
		const { passed, total, results } = JSON.parse(stdout);
		const failed = results.filter((result) => !result.passed).map(({ name }) => name);
		rows.push({ record, fault, passed, total, failed });
	}
	rmSync(project, { recursive: true });
}
console.log(JSON.stringify(rows, null, '\t'));
