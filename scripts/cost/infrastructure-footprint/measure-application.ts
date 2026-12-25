import { APPLICATION_TYPES } from './applications.ts';
import { type ConfigurationName, configurationNamed, type Service } from './configurations.ts';
import type { SocketWork } from './local-postgres.ts';
import { openSite, tally, visitorOf } from './local-site.ts';
import type { CapabilityOutcome } from './visitor-requests.ts';

export interface EssentialResult extends CapabilityOutcome {
	name: string;
	functionRuns: number;
	calls: ReturnType<typeof tally>;
	/** Database work beside the calls above. */
	overSockets: SocketWork;
}

type ProbeOutcomes = Record<string, CapabilityOutcome['outcome']>;

export interface OutageResult {
	lost: Service;
	during: ProbeOutcomes;
	after: ProbeOutcomes;
}

export interface RepeatedWork {
	repetitions: number;
	medianCpuMs: number;
	functionRuns: number;
	calls: ReturnType<typeof tally>;
	overSockets: SocketWork;
}

export interface ApplicationMeasurement {
	application: string;
	configuration: ConfigurationName;
	essentials: EssentialResult[];
	outages: OutageResult[];
	repeated: RepeatedWork | null;
	/** Digest of the model file the server built, to compare with the browser's. */
	builtFile: string | null;
}

/** Under the 30 a minute that one account may save or build. */
const REPETITIONS = 12;
const WARM_UP = 3;
const median = (values: number[]) => values.toSorted((a, b) => a - b)[Math.floor(values.length / 2)];

const [name, workDirectory, applicationName, mode] = process.argv.slice(2) as [
	ConfigurationName,
	string,
	string,
	string?,
];
const essentialsOnly = mode === 'essentials-only';
const application = APPLICATION_TYPES.find((candidate) => candidate.name === applicationName);
if (!application) throw new Error(`unknown application ${applicationName}`);
const local = await openSite(name, workDirectory);
const { services } = configurationNamed(name);
const socketWorkSince = (before: Partial<SocketWork>): SocketWork => ({
	transactions: (local.overSockets?.transactions ?? 0) - (before.transactions ?? 0),
	statements: (local.overSockets?.statements ?? 0) - (before.statements ?? 0),
});

const { visitor, received, forget } = visitorOf(local);
const essentials: EssentialResult[] = [];
let builtFile: string | null = null;
for (const { name: essential, use } of application.essentials(visitor, local.site)) {
	forget();
	const before = { ...local.overSockets };
	const { file, ...verdict } = (await use()) as CapabilityOutcome & { file?: string };
	builtFile = file ?? builtFile;
	const sent = received();
	const needed = !local.functions && sent.some(({ answeredBy }) => answeredBy === 'function');
	essentials.push({
		name: essential,
		...(needed ? { outcome: 'unsupported' as const } : verdict),
		functionRuns: local.functions ? sent.filter(({ answeredBy }) => answeredBy === 'function').length : 0,
		calls: tally(sent.flatMap(({ serviceCalls }) => serviceCalls)),
		overSockets: socketWorkSince(before),
	});
	if (essentialsOnly && verdict.outcome !== 'served') break;
}

const outages: OutageResult[] = [];
let repeated: RepeatedWork | null = null;
const complete = essentials.every(({ outcome }) => outcome === 'served');
// Before the outages: the Redis client stays suspended for a while after one.
if (complete && application.repeated && !essentialsOnly) {
	const other = visitorOf(local);
	other.visitor.session = visitor.session;
	const work = application.repeated(other.visitor);
	for (let time = 0; time < WARM_UP; time++) await work();
	other.forget();
	const socketsBefore = { ...local.overSockets };
	const cpu: number[] = [];
	for (let time = 0; time < REPETITIONS; time++) {
		const before = process.cpuUsage();
		const { outcome, loss } = await work();
		const { user, system } = process.cpuUsage(before);
		if (outcome !== 'served') throw new Error(`${application.name}: repetition ${time} ${outcome}, ${loss}`);
		cpu.push((user + system) / 1000);
	}
	const sent = other.received();
	repeated = {
		repetitions: REPETITIONS,
		medianCpuMs: median(cpu),
		functionRuns: sent.length,
		calls: tally(sent.flatMap(({ serviceCalls }) => serviceCalls)),
		overSockets: socketWorkSince(socketsBefore),
	};
}
if (complete && application.probes && !essentialsOnly) {
	const probes = application.probes(visitor);
	const askAll = async (order: readonly string[]) => {
		const outcomes: ProbeOutcomes = {};
		for (const probe of order) outcomes[probe] = (await probes[probe]()).outcome;
		return outcomes;
	};
	const order = Object.keys(probes);
	const before = await askAll(order);
	const broken = order.filter((probe) => before[probe] !== 'served');
	if (broken.length > 0) throw new Error(`${application.name}: ${broken.join(', ')} fails before any outage`);
	for (const { lost } of application.outages) {
		if (!services.includes(lost)) continue;
		local.outages.add(lost);
		const during = await askAll(order);
		local.outages.delete(lost);
		// What was saved before the outage is read before anything is saved again.
		outages.push({ lost, during, after: await askAll(order.toReversed()) });
	}
}
const result: ApplicationMeasurement = {
	application: application.name,
	configuration: name,
	essentials,
	outages,
	repeated,
	builtFile,
};
process.stdout.write(JSON.stringify(result), () => process.exit(0));
