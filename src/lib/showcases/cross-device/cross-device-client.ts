import { CROSS_DEVICE_API } from './cross-device-view.ts';

export type ApiAnswer<T> = { ok: true; data: T } | { ok: false; status: number; code: string };

export async function crossDeviceCall<T = null>(
	path: string,
	method: 'GET' | 'POST' | 'DELETE' = 'GET',
	body?: unknown,
): Promise<ApiAnswer<T>> {
	try {
		const response = await fetch(`${CROSS_DEVICE_API}${path}`, {
			method,
			credentials: 'same-origin',
			headers: {
				'x-requested-with': 'fetch',
				...(body === undefined ? {} : { 'content-type': 'application/json' }),
			},
			body: body === undefined ? undefined : JSON.stringify(body),
		});
		if (response.status === 204) return { ok: true, data: null as T };
		const payload = await response.json().catch(() => null);
		if (response.ok) return { ok: true, data: payload?.data as T };
		return { ok: false, status: response.status, code: payload?.error?.code ?? 'unknown' };
	} catch {
		return { ok: false, status: 0, code: 'network' };
	}
}

export function fillCopy(template: string, values: Record<string, string | number>): string {
	return template.replace(/\{(\w+)\}/g, (whole, name: string) => (name in values ? String(values[name]) : whole));
}

export type HybridCapability = 'yes' | 'no' | 'unknown' | 'none';

export async function hybridCapability(): Promise<HybridCapability> {
	const credential = (globalThis as { PublicKeyCredential?: unknown }).PublicKeyCredential as
		| { getClientCapabilities?: () => Promise<Record<string, boolean>> }
		| undefined;
	if (!credential) return 'none';
	if (typeof credential.getClientCapabilities !== 'function') return 'unknown';
	try {
		const capabilities = await credential.getClientCapabilities();
		if (!('hybridTransport' in capabilities)) return 'unknown';
		return capabilities.hybridTransport ? 'yes' : 'no';
	} catch {
		return 'unknown';
	}
}

export function isCeremonyDismissal(error: unknown): boolean {
	const name = (error as { name?: string })?.name;
	return name === 'NotAllowedError' || name === 'AbortError';
}
