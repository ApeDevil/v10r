import { spawn } from 'node:child_process';
import { join, resolve } from 'node:path';

const [need, project, core = '0'] = process.argv.slice(2);
const onOneCore = (...parts) => spawn('taskset', ['-c', core, 'node', ...parts], { stdio: 'inherit' });
const rival = onOneCore('-e', 'for (;;);');
const check = onOneCore('--max-old-space-size=64', join(import.meta.dirname, `${need}.mjs`), resolve(project));
check.on('exit', (code) => {
	rival.kill();
	process.exitCode = code ?? 1;
});
