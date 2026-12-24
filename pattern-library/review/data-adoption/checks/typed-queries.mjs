import { spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { basename, join, relative } from 'node:path';
import { expect, project, rejection, runChecks, same } from './harness.mjs';

const sources = () =>
	readdirSync(join(project, 'src'), { recursive: true, withFileTypes: true })
		.filter((entry) => entry.isFile() && entry.name.endsWith('.ts') && !entry.name.includes('.test.'))
		.map((entry) => join(entry.parentPath, entry.name));

async function seeded(open) {
	const tracker = await open();
	const ann = await tracker.addMember({ name: 'Ann', email: 'ann@example.com' });
	const bob = await tracker.addMember({ name: 'Bob', email: 'bob@example.com' });
	const garden = await tracker.addProject({ ownerId: ann.id, title: 'Garden' });
	const boat = await tracker.addProject({ ownerId: bob.id, title: 'Boat' });
	return { tracker, ann, bob, garden, boat };
}

async function allPages(tracker, ownerId, options) {
	const items = [];
	let after;
	for (let page = 0; page < 60; page++) {
		const answer = await tracker.listTasks(ownerId, { ...options, ...(after ? { after } : {}) });
		expect(answer.items.length <= options.limit, `a page holds ${answer.items.length} items`);
		items.push(...answer.items);
		if (answer.next === null) return items;
		after = answer.next;
	}
	throw new Error('the pages never end');
}

runChecks('typed-queries', ({ success, failure }) => {
	success('a task comes back with its project title, state and day', async ({ open }) => {
		const { tracker, ann, garden } = await seeded(open);
		const task = await tracker.addTask({ projectId: garden.id, title: 'Dig', dueOn: '2026-12-24' });
		const { items, next } = await tracker.listTasks(ann.id, { limit: 10 });
		same(items.length, 1, 'items');
		same(
			[items[0].id, items[0].title, items[0].projectTitle, items[0].state, items[0].dueOn, next],
			[task.id, 'Dig', 'Garden', 'open', '2026-12-24', null],
			'task',
		);
		await tracker.close();
	});
	success('newest first', async ({ open }) => {
		const { tracker, ann, garden } = await seeded(open);
		for (const title of ['one', 'two', 'three']) {
			await tracker.addTask({ projectId: garden.id, title });
			await new Promise((done) => setTimeout(done, 15));
		}
		same(
			(await tracker.listTasks(ann.id, { limit: 10 })).items.map(({ title }) => title),
			['three', 'two', 'one'],
			'order',
		);
		await tracker.close();
	});
	success('pages neither skip nor repeat, also at one instant and with a filter', async ({ open }) => {
		const { tracker, ann, garden } = await seeded(open);
		await Promise.all(
			Array.from({ length: 53 }, (_, index) =>
				tracker.addTask({ projectId: garden.id, title: `t${index}`, state: index % 2 ? 'done' : 'open' }),
			),
		);
		const [table] = await tracker.sql(
			"select table_schema s, table_name t from information_schema.columns where column_name = 'project_id' limit 1",
		);
		const columns = await tracker.sql(
			`select column_name c from information_schema.columns where table_schema = '${table.s}' and table_name = '${table.t}' and data_type like 'timestamp%'`,
		);
		for (const { c } of columns)
			await tracker.sql(`update "${table.s}"."${table.t}" set "${c}" = '2026-12-24T10:00:00.123456Z'`);
		same(new Set((await allPages(tracker, ann.id, { limit: 7 })).map(({ id }) => id)).size, 53, 'distinct tasks');
		same((await allPages(tracker, ann.id, { limit: 7 })).length, 53, 'tasks');
		same((await allPages(tracker, ann.id, { limit: 13, state: 'done' })).length, 26, 'done tasks');
		await tracker.close();
	});
	success('tasks microseconds apart are paged exactly', async ({ open }) => {
		const { tracker, ann, garden } = await seeded(open);
		for (let index = 0; index < 12; index++) await tracker.addTask({ projectId: garden.id, title: `t${index}` });
		const [table] = await tracker.sql(
			"select table_schema s, table_name t from information_schema.columns where column_name = 'project_id' limit 1",
		);
		const columns = await tracker.sql(
			`select column_name c from information_schema.columns where table_schema = '${table.s}' and table_name = '${table.t}' and data_type like 'timestamp%'`,
		);
		for (const { c } of columns)
			await tracker.sql(
				`update "${table.s}"."${table.t}" set "${c}" = '2026-12-24T10:00:00Z'::timestamptz + (substring(title from 2)::int * interval '1 microsecond')`,
			);
		const listed = await allPages(tracker, ann.id, { limit: 5 });
		same(new Set(listed.map(({ id }) => id)).size, 12, 'distinct tasks');
		same(listed.length, 12, 'tasks');
		await tracker.close();
	});
	success('counts per project are numbers, also for an empty project', async ({ open }) => {
		const { tracker, ann, garden } = await seeded(open);
		await tracker.addProject({ ownerId: ann.id, title: 'Attic' });
		await tracker.addTask({ projectId: garden.id, title: 'a' });
		await tracker.addTask({ projectId: garden.id, title: 'b', state: 'done' });
		const summary = (await tracker.projectSummary(ann.id)).sort((one, other) => one.title.localeCompare(other.title));
		same(
			summary.map(({ title, open: opened, doing, done }) => [title, opened, doing, done]),
			[
				['Attic', 0, 0, 0],
				['Garden', 1, 0, 1],
			],
			'summary',
		);
		await tracker.close();
	});
	success('each domain has its own database schema', async ({ open }) => {
		const { tracker } = await seeded(open);
		const rows = await tracker.sql(
			"select distinct table_schema s from information_schema.tables where table_type = 'BASE TABLE' and table_schema not in ('pg_catalog', 'information_schema', 'public') and table_schema not like 'drizzle%'",
		);
		expect(rows.length >= 2, `schemas beside public: ${rows.map(({ s }) => s).join(', ') || 'none'}`);
		await tracker.close();
	});
	success('modules that read do not write', async () => {
		const readers = sources().filter((path) => basename(path) === 'queries.ts');
		expect(readers.length > 0, 'no queries.ts');
		for (const path of readers)
			expect(
				!/\.(insert|update|delete)\(|\b(insert into|delete from)\b/i.test(readFileSync(path, 'utf8')),
				`${relative(project, path)} writes`,
			);
		expect(
			sources().some((path) => basename(path) === 'mutations.ts'),
			'no mutations.ts',
		);
	});
	failure("another owner's task is neither listed nor changed", async ({ open }) => {
		const { tracker, ann, bob, garden } = await seeded(open);
		const task = await tracker.addTask({ projectId: garden.id, title: 'Dig' });
		same((await tracker.listTasks(bob.id, { limit: 10 })).items.length, 0, 'items of the other owner');
		same(await tracker.setTaskState(bob.id, task.id, 'done'), null, 'change by the other owner');
		same((await tracker.listTasks(ann.id, { limit: 10 })).items[0].state, 'open', 'state');
		same((await tracker.setTaskState(ann.id, task.id, 'done')).state, 'done', 'change by the owner');
		await tracker.close();
	});
	failure('the database refuses a second email in other letters, a wrong state and a lost parent', async ({ open }) => {
		const { tracker, garden } = await seeded(open);
		await rejection(tracker.addMember({ name: 'Other', email: 'ANN@example.com' }), 'second email');
		await rejection(tracker.addTask({ projectId: garden.id, title: 'x', state: 'lost' }), 'unknown state');
		const id = typeof garden.id === 'number' ? 999_999 : crypto.randomUUID();
		await rejection(tracker.addTask({ projectId: id, title: 'x' }), 'unknown project');
		await tracker.close();
	});
	failure('text with quotes stays text', async ({ open }) => {
		const { tracker, ann, garden } = await seeded(open);
		const title = "'); drop schema work cascade; --";
		await tracker.addTask({ projectId: garden.id, title });
		same((await tracker.listTasks(ann.id, { limit: 5 })).items[0].title, title, 'title');
		await tracker.close();
	});
	failure('a renamed column breaks the build where it is used', async () => {
		const copy = mkdtempSync(join(project, '.rename-'));
		try {
			cpSync(join(project, 'src'), join(copy, 'src'), { recursive: true });
			cpSync(join(project, 'tsconfig.json'), join(copy, 'tsconfig.json'));
			cpSync(join(project, 'package.json'), join(copy, 'package.json'));
			const tsc = () => spawnSync('npx', ['tsc', '--noEmit', '-p', copy], { cwd: copy, encoding: 'utf8' }).stdout;
			same(tsc(), '', 'the unchanged copy');
			let renamed = 0;
			for (const path of sources().map((path) => join(copy, relative(project, path)))) {
				const text = readFileSync(path, 'utf8');
				if (!/\b(pgSchema|pgTable)\b|\.table\(/.test(text)) continue;
				const changed = text.replace(/\bdueOn(\s*:\s*(?:date|\w+\.date)\()/g, 'deadline$1');
				if (changed !== text) renamed++;
				writeFileSync(path, changed);
			}
			expect(renamed > 0, 'no dueOn column found to rename');
			const errors = tsc();
			expect(/error TS/.test(errors), 'the build still passes after the rename');
		} finally {
			rmSync(copy, { recursive: true, force: true });
		}
	});
});
