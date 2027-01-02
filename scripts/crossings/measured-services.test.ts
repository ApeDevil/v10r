import { describe, expect, it } from 'vitest';
import { ADDITIONAL_SERVICES_VARIABLE, selectServices } from './measured-services.ts';

const SECRET = 'a-password';
const endpointOf = (service: string, environment: Record<string, string>) =>
	selectServices(environment).measurable.find((measured) => measured.service === service)?.endpoint;

describe('selecting the services to measure', () => {
	it('keeps host and port of a database address and drops the credentials', () => {
		const selection = selectServices({
			NEON_DATABASE_URL_PROD: `postgresql://owner:${SECRET}@db.example.com/app?sslmode=require`,
		});
		expect(selection.measurable).toEqual([
			{ service: 'relational-database', endpoint: { host: 'db.example.com', port: 5432, tlsStart: 'postgres' } },
		]);
		expect(JSON.stringify(selection)).not.toContain(SECRET);
	});

	it.each([
		['website', { VERCEL_PROJECT_PRODUCTION_URL: 'www.example.com' }, 'www.example.com', 443],
		['graph-database', { NEO4J_URI: 'neo4j+s://graph.example.com' }, 'graph.example.com', 7687],
		['object-storage', { R2_ACCOUNT_ID: 'abc' }, 'abc.r2.cloudflarestorage.com', 443],
		['email', { [ADDITIONAL_SERVICES_VARIABLE]: 'email=https://mail.example.com:8443/send' }, 'mail.example.com', 8443],
	])('reads the address of %s', (service, environment, host, port) => {
		expect(endpointOf(service, environment as Record<string, string>)).toEqual({ host, port, tlsStart: 'immediate' });
	});

	it('skips a service without an address or without TLS and says why', () => {
		const { measurable, skipped } = selectServices({ EXTERNAL_SERVICE_REMOTE_URL: 'http://localhost:8080' });
		expect(measurable).toEqual([]);
		expect(skipped).toContainEqual({ service: 'external-service', reason: 'its address is not one that starts TLS' });
		expect(skipped).toContainEqual({ service: 'website', reason: 'no address in the environment' });
	});

	it.each([
		'https://private.example.com',
		'private.example.com=https://private.example.com',
		'website=https://private.example.com',
	])('refuses the entry %s without repeating it', (entry) => {
		const select = () => selectServices({ [ADDITIONAL_SERVICES_VARIABLE]: entry });
		expect(select).toThrow(/entry 1 needs the form/);
		expect(select).not.toThrow(/private\.example/);
	});
});
