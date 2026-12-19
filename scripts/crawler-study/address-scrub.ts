const ADDRESS_KEYS = new Set([
	'ip',
	'clientip',
	'remoteip',
	'sourceip',
	'ipaddress',
	'remoteaddr',
	'remoteaddress',
	'xforwardedfor',
	'xrealip',
]);

const IPV4 = /^\d{1,3}(?:\.\d{1,3}){3}(?::\d{1,5})?(?:\/\d{1,2})?$/;
const IPV6_COMPRESSED =
	/^\[?[0-9a-f]{0,4}(?::[0-9a-f]{0,4})*::(?:[0-9a-f]{0,4}:?)*(?:\d{1,3}(?:\.\d{1,3}){3})?(?:%\w+)?\]?(?::\d{1,5})?(?:\/\d{1,3})?$/i;
const IPV6_FULL = /^\[?(?:[0-9a-f]{1,4}:){7}[0-9a-f]{1,4}(?:%\w+)?\]?(?::\d{1,5})?(?:\/\d{1,3})?$/i;

export const SCRUBBED_ADDRESS = '[address]';

export function isAddress(value: string): boolean {
	const trimmed = value.trim();
	return IPV4.test(trimmed) || IPV6_FULL.test(trimmed) || (trimmed.includes('::') && IPV6_COMPRESSED.test(trimmed));
}

function isAddressKey(key: string): boolean {
	return ADDRESS_KEYS.has(key.toLowerCase().replace(/[^a-z0-9]/g, ''));
}

export function scrubAddresses(value: unknown): unknown {
	if (typeof value === 'string') return isAddress(value) ? SCRUBBED_ADDRESS : value;
	if (Array.isArray(value)) return value.map(scrubAddresses);
	if (value !== null && typeof value === 'object') {
		const out: Record<string, unknown> = {};
		for (const [key, inner] of Object.entries(value)) {
			out[key] = isAddressKey(key) && inner !== null && inner !== undefined ? SCRUBBED_ADDRESS : scrubAddresses(inner);
		}
		return out;
	}
	return value;
}

export function scrubAddressText(text: string): string {
	return text
		.replace(/\b\d{1,3}(?:\.\d{1,3}){3}\b/g, SCRUBBED_ADDRESS)
		.replace(/(?<![\w:])(?:[0-9a-f]{1,4}:){7}[0-9a-f]{1,4}(?![\w:])/gi, SCRUBBED_ADDRESS)
		.replace(/(?<![\w:])(?:[0-9a-f]{1,4}:){1,6}:(?:[0-9a-f]{1,4}(?::[0-9a-f]{1,4})*)?(?![\w:])/gi, SCRUBBED_ADDRESS);
}

function scrubLine(line: string): string {
	try {
		return JSON.stringify(scrubAddresses(JSON.parse(line)));
	} catch {
		return scrubAddressText(line);
	}
}

export function scrubOutput(output: string): string {
	try {
		return JSON.stringify(scrubAddresses(JSON.parse(output)));
	} catch {
		return output.split('\n').map(scrubLine).join('\n');
	}
}
