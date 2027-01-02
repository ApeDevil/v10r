import type { TlsEndpoint } from './transport-proof.ts';

export interface MeasuredService {
	service: string;
	endpoint: TlsEndpoint;
}

export interface ServiceSelection {
	measurable: MeasuredService[];
	skipped: { service: string; reason: string }[];
}

type Environment = Record<string, string | undefined>;

export const ADDITIONAL_SERVICES_VARIABLE = 'CROSSINGS_TO_MEASURE';

const KNOWN_SERVICES: { service: string; variable: string; address?: (value: string) => string }[] = [
	{ service: 'website', variable: 'VERCEL_PROJECT_PRODUCTION_URL', address: (host) => `https://${host}` },
	{ service: 'relational-database', variable: 'NEON_DATABASE_URL_PROD' },
	{ service: 'graph-database', variable: 'NEO4J_URI' },
	{ service: 'key-value-store', variable: 'UPSTASH_REDIS_REST_URL' },
	{
		service: 'object-storage',
		variable: 'R2_ACCOUNT_ID',
		address: (account) => `https://${account}.r2.cloudflarestorage.com`,
	},
	{ service: 'external-service', variable: 'EXTERNAL_SERVICE_REMOTE_URL' },
];

const ENCRYPTED_SCHEMES: Record<string, Pick<TlsEndpoint, 'port' | 'tlsStart'>> = {
	'https:': { port: 443, tlsStart: 'immediate' },
	'neo4j+s:': { port: 7687, tlsStart: 'immediate' },
	'bolt+s:': { port: 7687, tlsStart: 'immediate' },
	'rediss:': { port: 6379, tlsStart: 'immediate' },
	'postgres:': { port: 5432, tlsStart: 'postgres' },
	'postgresql:': { port: 5432, tlsStart: 'postgres' },
};

const SERVICE_NAME = /^[a-z][a-z0-9-]*$/;

export function selectServices(environment: Environment): ServiceSelection {
	const selection: ServiceSelection = { measurable: [], skipped: [] };
	for (const { service, address } of [...knownAddresses(environment), ...additionalAddresses(environment)]) {
		if (!address) {
			selection.skipped.push({ service, reason: 'no address in the environment' });
			continue;
		}
		const endpoint = readEndpoint(address);
		if (endpoint) selection.measurable.push({ service, endpoint });
		else selection.skipped.push({ service, reason: 'its address is not one that starts TLS' });
	}
	return selection;
}

function knownAddresses(environment: Environment) {
	return KNOWN_SERVICES.map(({ service, variable, address = (value) => value }) => {
		const value = environment[variable];
		return { service, address: value && address(value) };
	});
}

function additionalAddresses(environment: Environment) {
	const entries = environment[ADDITIONAL_SERVICES_VARIABLE]?.split(/\s+/).filter(Boolean) ?? [];
	return entries.map((entry, index) => {
		const separator = entry.indexOf('=');
		const service = entry.slice(0, separator);
		if (separator < 1 || !SERVICE_NAME.test(service) || KNOWN_SERVICES.some((known) => known.service === service))
			throw new Error(
				`${ADDITIONAL_SERVICES_VARIABLE}: entry ${index + 1} needs the form kind-of-service=address, with a kind that is not built in`,
			);
		return { service, address: entry.slice(separator + 1) };
	});
}

function readEndpoint(address: string): TlsEndpoint | undefined {
	if (!URL.canParse(address)) return undefined;
	const { protocol, hostname, port } = new URL(address);
	const scheme = ENCRYPTED_SCHEMES[protocol];
	if (!scheme || !hostname) return undefined;
	return {
		host: hostname.replace(/^\[|\]$/g, ''),
		port: port ? Number(port) : scheme.port,
		tlsStart: scheme.tlsStart,
	};
}
