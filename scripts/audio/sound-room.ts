import { type ChildProcess, spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const SPEAKER = 'v10r_speaker';
const WAV_HEADER_BYTES = 44;
const START_DEADLINE_MS = 10_000;

export interface SoundRoom {
	env: NodeJS.ProcessEnv;
	record(wavPath: string): Recording;
	play(wavPath: string): void;
}

export interface Recording {
	started: Promise<void>;
	stop(): Promise<void>;
}

function endGroup(child: ChildProcess): Promise<void> {
	if (child.pid === undefined) return Promise.resolve();
	const group = -child.pid;
	const signalGroup = (signal: NodeJS.Signals) => {
		try {
			process.kill(group, signal);
		} catch (error) {
			if ((error as NodeJS.ErrnoException).code !== 'ESRCH') throw error;
		}
	};
	if (child.exitCode !== null || child.signalCode !== null) {
		signalGroup('SIGKILL');
		return Promise.resolve();
	}
	return new Promise((resolve) => {
		const force = setTimeout(() => signalGroup('SIGKILL'), 2_000);
		child.once('exit', () => {
			clearTimeout(force);
			signalGroup('SIGKILL');
			resolve();
		});
		signalGroup('SIGTERM');
	});
}

async function untilReady(child: ChildProcess, name: string, ready: () => boolean): Promise<void> {
	const deadline = Date.now() + START_DEADLINE_MS;
	while (!ready()) {
		if (child.exitCode !== null || Date.now() > deadline) throw new Error(`${name} did not start.`);
		await new Promise((resolve) => setTimeout(resolve, 50));
	}
}

export async function withSoundRoom<T>(use: (room: SoundRoom) => Promise<T>): Promise<T> {
	const home = mkdtempSync(join(tmpdir(), 'v10r-sound-'));
	const env = {
		...process.env,
		XDG_RUNTIME_DIR: home,
		PULSE_RUNTIME_PATH: join(home, 'pulse'),
		PULSE_SERVER: `unix:${join(home, 'pulse-socket')}`,
		PULSE_SINK: SPEAKER,
		SPEECHD_ADDRESS: `unix_socket:${join(home, 'speech-socket')}`,
	};
	const started: ChildProcess[] = [];
	const start = (command: string, args: string[]) => {
		const child = spawn(command, args, { env, stdio: 'ignore', detached: true });
		child.on('error', () => undefined);
		started.push(child);
		return child;
	};
	const leave = async () => {
		for (const child of started.reverse()) await endGroup(child);
		rmSync(home, { recursive: true, force: true });
	};
	const interrupted = () => void leave().then(() => process.exit(130));
	process.once('SIGINT', interrupted);
	process.once('SIGTERM', interrupted);
	try {
		const sound = start('pulseaudio', [
			'-n',
			'--daemonize=no',
			'--exit-idle-time=-1',
			'--use-pid-file=no',
			'--disable-shm=yes',
			`--load=module-null-sink sink_name=${SPEAKER} rate=48000 channels=1`,
			`--load=module-native-protocol-unix auth-anonymous=1 socket=${join(home, 'pulse-socket')}`,
		]);
		await untilReady(sound, 'PulseAudio', () => spawnSync('pactl', ['info'], { env }).status === 0);
		const speech = start('speech-dispatcher', [
			'--run-single',
			'--communication-method=unix_socket',
			`--socket-path=${join(home, 'speech-socket')}`,
			`--pid-file=${join(home, 'speech.pid')}`,
			`--log-dir=${home}`,
			'--timeout=0',
		]);
		await untilReady(speech, 'speech-dispatcher', () => existsSync(join(home, 'speech-socket')));
		return await use({
			env,
			record(wavPath) {
				const recorder = start('parecord', [
					`--device=${SPEAKER}.monitor`,
					'--file-format=wav',
					'--format=s16le',
					'--rate=48000',
					'--channels=1',
					'--latency-msec=50',
					wavPath,
				]);
				return {
					started: untilReady(
						recorder,
						'parecord',
						() => existsSync(wavPath) && statSync(wavPath).size > WAV_HEADER_BYTES,
					),
					async stop() {
						await new Promise((resolve) => setTimeout(resolve, 500));
						await new Promise<void>((resolve) => {
							recorder.once('exit', () => resolve());
							recorder.kill('SIGINT');
						});
					},
				};
			},
			play(wavPath) {
				const played = spawnSync('paplay', [wavPath], { env, encoding: 'utf8' });
				if (played.status !== 0) throw new Error(`paplay failed: ${played.stderr}`);
			},
		});
	} finally {
		process.off('SIGINT', interrupted);
		process.off('SIGTERM', interrupted);
		await leave();
	}
}
