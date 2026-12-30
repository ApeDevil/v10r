import { type ChildProcess, spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PYTHON, SPOKEN_LANGUAGES, voiceModel, voiceName } from './toolkit.ts';

const SPEAKER = 'v10r_speaker';
export const RECORDING_RATE = 48_000;
const WAV_HEADER_BYTES = 44;
const BYTES_PER_MS = (RECORDING_RATE * 2) / 1000;
const START_DEADLINE_MS = 10_000;
const VOICE_RATE = 22_050;
const STEADY_MS = 60;
const LOST_SOUND_MS = 300;

export interface SoundRoom {
	env: NodeJS.ProcessEnv;
	record(wavPath: string): Recording;
	play(wavPath: string): void;
	mute(muted: boolean): void;
}

export interface Recording {
	/** Settles with the time of the first sample, in milliseconds since 1970. */
	started: Promise<number>;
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

function writeSpeechSettings(home: string): string {
	const settings = join(home, 'speech-settings');
	const models = join(home, 'voices');
	mkdirSync(join(settings, 'modules'), { recursive: true });
	mkdirSync(models);
	for (const language of SPOKEN_LANGUAGES)
		for (const suffix of ['', '.json'])
			symlinkSync(`${voiceModel(language)}${suffix}`, join(models, `${voiceName(language)}.onnx${suffix}`));
	writeFileSync(
		join(settings, 'speechd.conf'),
		'AudioOutputMethod "pulse"\nAddModule "piper" "sd_generic" "piper.conf"\nDefaultModule "piper"\n',
	);
	writeFileSync(
		join(settings, 'modules/piper.conf'),
		[
			`GenericExecuteSynth "printf %s \\'$DATA\\' | ${PYTHON} -I -m piper_tts -m ${models}/$VOICE.onnx --noise-scale 0 --noise-w-scale 0 --output-raw | paplay --raw --rate=${VOICE_RATE} --format=s16le --channels=1"`,
			'GenericMaxChunkLength 100000',
			'GenericDelimiters ""',
			...SPOKEN_LANGUAGES.flatMap((language) => [
				`GenericLanguage "${language}" "${language}" "utf-8"`,
				`AddVoice "${language}" "FEMALE1" "${voiceName(language)}"`,
			]),
			'',
		].join('\n'),
	);
	return settings;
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
			`--load=module-null-sink sink_name=${SPEAKER} rate=${RECORDING_RATE} channels=1`,
			`--load=module-native-protocol-unix auth-anonymous=1 socket=${join(home, 'pulse-socket')}`,
		]);
		await untilReady(sound, 'PulseAudio', () => spawnSync('pactl', ['info'], { env }).status === 0);
		const speech = start('speech-dispatcher', [
			'--run-single',
			`--config-dir=${writeSpeechSettings(home)}`,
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
					`--rate=${RECORDING_RATE}`,
					'--channels=1',
					'--latency-msec=50',
					wavPath,
				]);
				const firstSampleAt = () => Date.now() - (statSync(wavPath).size - WAV_HEADER_BYTES) / BYTES_PER_MS;
				let startedAt = 0;
				const steady = async () => {
					await untilReady(
						recorder,
						'parecord',
						() => existsSync(wavPath) && statSync(wavPath).size > WAV_HEADER_BYTES,
					);
					const deadline = Date.now() + START_DEADLINE_MS;
					for (let before = Number.NaN; !(Math.abs(startedAt - before) < STEADY_MS); ) {
						if (Date.now() > deadline) throw new Error('The recording never became steady.');
						before = startedAt || Number.NaN;
						await new Promise((resolve) => setTimeout(resolve, 400));
						startedAt = firstSampleAt();
					}
					return startedAt;
				};
				return {
					started: steady(),
					async stop() {
						await new Promise((resolve) => setTimeout(resolve, 500));
						const lost = firstSampleAt() - startedAt;
						await new Promise<void>((resolve) => {
							recorder.once('exit', () => resolve());
							recorder.kill('SIGINT');
						});
						if (startedAt > 0 && lost > LOST_SOUND_MS)
							throw new Error(`The recording lost ${Math.round(lost)} ms of sound; the machine is too busy.`);
					},
				};
			},
			play(wavPath) {
				const played = spawnSync('paplay', [wavPath], { env, encoding: 'utf8' });
				if (played.status !== 0) throw new Error(`paplay failed: ${played.stderr}`);
			},
			mute(muted) {
				const set = spawnSync('pactl', ['set-sink-mute', SPEAKER, muted ? '1' : '0'], { env, encoding: 'utf8' });
				if (set.status !== 0) throw new Error(`pactl failed: ${set.stderr}`);
			},
		});
	} finally {
		process.off('SIGINT', interrupted);
		process.off('SIGTERM', interrupted);
		await leave();
	}
}
