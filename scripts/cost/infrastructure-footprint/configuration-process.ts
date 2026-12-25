import { spawn } from 'node:child_process';
import { join, resolve } from 'node:path';
import { type Configuration, type ConfigurationName, PLATFORM_VARIABLES } from './configurations.ts';

const HERE = resolve('scripts/cost/infrastructure-footprint');

interface EndedProcess {
	code: number;
	out: string;
	errors: string;
}

function endOf(command: string, args: string[], environment: NodeJS.ProcessEnv): Promise<EndedProcess> {
	return new Promise((done, fail) => {
		const child = spawn(command, args, { env: environment, stdio: ['ignore', 'pipe', 'pipe'] });
		const out: Buffer[] = [];
		const errors: Buffer[] = [];
		child.stdout.on('data', (chunk: Buffer) => out.push(chunk));
		child.stderr.on('data', (chunk: Buffer) => errors.push(chunk));
		child.once('error', fail);
		child.once('close', (code) =>
			done({
				code: code ?? 1,
				out: Buffer.concat(out).toString('utf-8'),
				errors: Buffer.concat(errors).toString('utf-8').slice(-4000),
			}),
		);
	});
}

/** Run one measuring script in its own process, with only `variables` and what the platform sets. */
export const measureWith = (
	script: string,
	variables: Readonly<Record<string, string>>,
	name: ConfigurationName,
	workDirectory: string,
	...mode: string[]
) =>
	endOf(process.execPath, ['--experimental-strip-types', join(HERE, script), name, workDirectory, ...mode], {
		PATH: process.env.PATH,
		HOME: workDirectory,
		...PLATFORM_VARIABLES,
		...variables,
	});

export async function measured<Result>(
	script: string,
	configuration: Configuration,
	workDirectory: string,
	...mode: string[]
) {
	const { code, out, errors } = await measureWith(
		script,
		configuration.variables,
		configuration.name,
		workDirectory,
		...mode,
	);
	if (code !== 0) throw new Error(`${configuration.name} ${mode.join(' ')} ended with code ${code}\n${errors}`);
	return JSON.parse(out) as Result;
}

/** Leaves the schema and seed, and the search path, in `workDirectory` for every configuration to load. */
export async function buildDatabase(workDirectory: string): Promise<void> {
	const { code, errors } = await endOf('bun', [join(HERE, 'schema-dump.ts'), workDirectory], process.env);
	if (code !== 0) throw new Error(`the local database could not be built: ${errors}`);
}
