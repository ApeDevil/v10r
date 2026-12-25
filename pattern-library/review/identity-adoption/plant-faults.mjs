import { execFile } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';

const here = import.meta.dirname;
const workspace = resolve(process.argv[2] ?? '.');
const only = process.argv[3];
const run = promisify(execFile);

const FAULTS = {
	'guarded-site': {
		'an outage of the sessions counts as signed in': [
			'.catch(() => null) : null;',
			'.catch(() => ({ personId: admins[0] })) : null;',
		],
		'a guard on the pages only': ['if (!session)', 'if (!session && !api)'],
		'any signed-in person counts as admin': ['admin: isAdmin,', 'admin: () => true,'],
		'ownership is not asked': ['and ($2 or person_id = $3)', 'and ($2 or $3 <> $1)'],
		"someone else's post is named": [
			": problem(404, 'not found');\n\t\t\t},",
			": problem(404, 'not yours');\n\t\t\t},",
			'\tasync ({ personId, target }) => {',
			"\tasync ({ personId, target }) => {\n\t\t\t\tconst known = await db.query('select 1 from post where id::text = $1', [target]);\n\t\t\t\tif (known.rows.length === 0) return problem(404, 'not found');",
		],
		'the row is written after the act': [
			'await record(tx, `access_request.${state}`, personId, rows[0].person_id);',
			'setTimeout(() => record(db as never, state, personId, rows[0].person_id).catch(() => {}));',
		],
		'rows can be changed': [/create or replace trigger[^;]+;/, ''],
		'the age is judged by the sweep alone': [
			"state = 'open' and asked_at >= $3 returning",
			"state = 'open' and $3::timestamptz is not null returning",
		],
		'any address to go back to': ["if (!wanted?.startsWith('/')) return '/members';", 'if (wanted) return wanted;'],
		'a double slash passes': [
			'return target?.origin === origin',
			"if (wanted.startsWith('//')) return wanted;\n\treturn target?.origin === origin",
		],
		'cookies work from everywhere': ["request.headers.get('origin') !== url.origin", 'false'],
		'logout forgets the store': ['if (token) await sessions.delete(token);', ''],
	},
	'step-up': {
		'without a factor the gate is open': [
			"return { status: 'enrol' as const };",
			"return { status: 'done' as const, value: await action() };",
		],
		'the proof belongs to the person': ['JSON.stringify([sessionId, factorId])', 'JSON.stringify([factorId])'],
		'the proof outlives the factor': [
			'user_id text primary key, id uuid not null,',
			"user_id text primary key, id uuid not null default '00000000-0000-4000-8000-000000000000',",
			'insert into factor (user_id, sealed, id) values ($1, $2, $3)',
			'insert into factor (user_id, sealed) values ($1, $2 || left($3, 0))',
		],
		'an outage opens the gate': [
			'if (sharedEnd !== null) return false;',
			'if (sharedEnd !== null) return false;\n\t\tif (await store.get(proofKey(session)).then(() => false, () => true)) return true;',
		],
		'a silent store is waited for': [
			'Promise.race([work().catch(() => null), promise])',
			'Promise.race([work().catch(() => null)])',
		],
		'a code works for its whole window': ['one > Number(factor.last_step) && ', ''],
		'backup codes are kept': [
			'delete from backup_code where user_id = $1 and digest = $2 returning digest',
			'select digest from backup_code where user_id = $1 and digest = $2',
		],
		'wrong codes are not counted': ['windowOpen ? factor.wrong + 1 : 1', '1'],
		'the secret is only spelled differently': [
			'seal(secret, userId), randomUUID()]',
			"secret.toString('base64'), randomUUID()]",
			'unseal(factor.sealed, userId)',
			"Buffer.from(factor.sealed, 'base64')",
		],
		'signing out stays here': ["await tryStore(() => store.set(endedKey(sessionId), '1', PROOF_SECONDS));", ''],
		'enrolling again replaces the factor': [' where not factor.confirmed returning', ', confirmed = false returning'],
	},
	'key-rotation': {
		'the swap does not compare': ['and sealed = $4 returning', 'and $4::text is not null returning'],
		'the row is not part of the seal': [/JSON\.stringify\(\[owner, name\]\)/, "''"],
		'the date moves with the key': ['set sealed = $1 where owner', 'set sealed = $1, updated_at = now() where owner'],
		'older rows are left alone': [
			'if (secret !== null) return { secret, stale: true };',
			'if (secret !== null) return { secret, stale: false };',
		],
		'what does not open is deleted': [
			'if (!opened) outcome.unreadable++;',
			"if (!opened) {\n\t\t\t\t\toutcome.unreadable++;\n\t\t\t\t\tawait db.query('delete from credential where owner = $1 and name = $2', [owner, name]);\n\t\t\t\t}",
		],
		'zeros are a key': [/ \|\| \/\^0\+\$\/\.test\(hex\)/, ''],
	},
	'public-form': {
		'the library alone judges the work': [' || !solved.solution.derivedKey.startsWith(PREFIX)', ''],
		'the use is remembered here only': [
			'return (await answered(() => store.claim(key, seconds))) ?? true;',
			'return true;',
		],
		'the use is remembered there only': ['if (!(await local.claim(key, seconds))) return false;', ''],
		'attempts are counted here only': ['return everywhere ?? here;', 'return here;'],
		'an outage stops the count': ['return everywhere ?? here;', 'return everywhere ?? 0;'],
		'the age is not judged': ['if (!(Number(data?.until) > Date.now()))', 'if (false)'],
		'the time is not judged': ['if (!(Date.now() - Number(data?.startedAt) >= minFillMs))', 'if (false)'],
		'the trap is not judged': ["if (fields[TRAP]) return refuse(400, 'trap');", ''],
		'the message is in the log': [
			"event: 'form_refused', layer",
			"event: 'form_refused', message: lastMessage, layer",
			'const refuse =',
			"let lastMessage = '';\n\tconst refuse =",
			'const message = fields.message?.trim();',
			'const message = (lastMessage = fields.message?.trim());',
		],
	},
	'data-rights': {
		'the account goes although a file stayed': ['await files.delete(key);', 'await files.delete(key).catch(() => {});'],
		'a late upload is not looked for': ['if (left.rows.length > 0) throw new FileLeft();', ''],
		'the whole address is shown': ['ip: partOfAddress(String(row.ip))', 'ip: String(row.ip)'],
		'one broken part breaks the report': ['return { available: false as const };', "throw new Error('part');"],
		'the last step is several steps': [
			'await db.transaction(async (tx) => {',
			'await (async (tx: PGlite) => {',
			"await tx.query('delete from person where id = $1', [personId]);\n\t\t});",
			"await tx.query('delete from person where id = $1', [personId]);\n\t\t})(db);",
		],
		'the invoice goes too': ['update invoice set person_id = null where', 'delete from invoice where'],
		'a table with a person counts as settled': [
			'!settled.has(name) || (personal && !reported.has(name))',
			'!settled.has(name) && !personal',
		],
		'the period is off by a day': ['days * DAY_MS', '(days - 1) * DAY_MS'],
	},
};

async function score(need, project) {
	const { stdout } = await run('node', [join(here, 'checks', `${need}.mjs`), project]).catch((error) => error);
	const { passed, total, results } = JSON.parse(stdout);
	return { passed, total, failed: results.filter((result) => !result.passed).map(({ name }) => name) };
}

async function spoilOneByOne([need, faults]) {
	const project = mkdtempSync(join(tmpdir(), 'fault-'));
	cpSync(workspace, project, { recursive: true });
	const source = readFileSync(join(here, 'examples', `${need}.ts`), 'utf8');
	const rows = [];
	for (const [fault, edits] of Object.entries({ none: [], ...faults })) {
		let spoiled = source;
		for (let n = 0; n < edits.length; n += 2) {
			const next = spoiled.replace(edits[n], () => edits[n + 1]);
			if (next === spoiled) throw new Error(`${need}: "${fault}" no longer applies`);
			spoiled = next;
		}
		writeFileSync(join(project, 'src/index.ts'), spoiled);
		await run('npx', ['tsc', '--noCheck'], { cwd: project }).catch(({ stdout }) => {
			throw new Error(`${need}: "${fault}" does not compile: ${stdout}`);
		});
		rows.push({ need, fault, ...(await score(need, project)) });
	}
	rmSync(project, { recursive: true });
	return rows;
}

const chosen = Object.entries(FAULTS).filter(([need]) => !only || only === need);
console.log(JSON.stringify((await Promise.all(chosen.map(spoilOneByOne))).flat(), null, '\t'));
