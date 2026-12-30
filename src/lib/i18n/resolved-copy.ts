import type { Locale } from './runtime.ts';

export type CopyMessage = (inputs: never, options: { locale: Locale }) => string;

const PLACEHOLDERS = new Proxy({}, { get: (_, name) => `{${String(name)}}` }) as never;

/** Words resolved on the server for one locale, so a page ships one language; placeholders stay for the browser to fill. */
export function resolvedCopy<K extends string>(words: Record<K, CopyMessage>, locale: Locale): Record<K, string> {
	return Object.fromEntries(
		Object.entries<CopyMessage>(words).map(([key, message]) => [key, message(PLACEHOLDERS, { locale })]),
	) as Record<K, string>;
}

export function filledCopy(text: string, values: Record<string, string | number>): string {
	return text.replace(/\{(\w+)\}/g, (placeholder, name: string) => String(values[name] ?? placeholder));
}
