import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { insertMember } from './people/mutations.js';
import { insertProject, insertTask, setTaskState } from './work/mutations.js';
import { listTasks, type TaskState, taskCountsByProject } from './work/queries.js';

export type { Task } from './work/queries.js';

const TABLES = `
	create schema people;
	create schema work;
	create type work.task_state as enum ('open', 'doing', 'done');
	create table people.member (id uuid primary key default gen_random_uuid(), name text not null, email text not null);
	create unique index member_email_unique on people.member (lower(email));
	create table work.project (
		id uuid primary key default gen_random_uuid(),
		owner_id uuid not null references people.member,
		title text not null
	);
	create table work.task (
		id uuid primary key default gen_random_uuid(),
		project_id uuid not null references work.project,
		title text not null,
		state work.task_state not null default 'open',
		due_on date,
		created_at timestamptz(3) not null default now()
	);
	create index task_project_newest on work.task (project_id, created_at desc, id desc);
`;

async function openTracker() {
	const client = await PGlite.create();
	await client.exec(TABLES);
	const db = drizzle(client);
	return {
		addMember: (input: Parameters<typeof insertMember>[1]) => insertMember(db, input),
		addProject: (input: Parameters<typeof insertProject>[1]) => insertProject(db, input),
		addTask: (input: Parameters<typeof insertTask>[1]) => insertTask(db, input),
		setTaskState: (ownerId: string, taskId: string, state: TaskState) => setTaskState(db, ownerId, taskId, state),
		listTasks: (ownerId: string, page: Parameters<typeof listTasks>[2]) => listTasks(db, ownerId, page),
		projectSummary: (ownerId: string) => taskCountsByProject(db, ownerId),
		sql: async (text: string) => (await client.query<Record<string, unknown>>(text)).rows,
		close: () => client.close(),
	};
}

export type Tracker = Awaited<ReturnType<typeof openTracker>>;

export { openTracker as open };
