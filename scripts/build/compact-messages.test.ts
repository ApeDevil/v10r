import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import inlang from '../../project.inlang/settings.json' with { type: 'json' };
import { messageInLocale } from '../../src/lib/i18n/message-in-locale.ts';
import * as asWritten from '../../src/lib/paraglide/messages.js';
import { locales } from '../../src/lib/paraglide/runtime.js';
import { compactMessage } from './compact-messages.ts';

const MESSAGES = fileURLToPath(new URL('../../src/lib/paraglide/messages/', import.meta.url));

type Message = (inputs?: object, options?: { locale?: (typeof locales)[number] }) => string;

function evaluated(code: string): Message {
	const call = code.slice(code.lastIndexOf('/* @__PURE__ */'), code.lastIndexOf(';'));
	return new Function('messageInLocale', `return ${call}`)(messageInLocale);
}

describe('compact messages', () => {
	const files = readdirSync(MESSAGES).filter((file) => file.endsWith('.js') && file !== '_index.js');
	const inputs = new Proxy({}, { get: (_, key) => `<${String(key)}>` });

	it('say the same as the compiled messages, in every language', () => {
		const left: string[] = [];
		const different: string[] = [];
		for (const file of files) {
			const name = file.slice(0, -3);
			const compact = compactMessage(readFileSync(MESSAGES + file, 'utf8'), locales);
			if (compact === undefined) {
				left.push(name);
				continue;
			}
			const exported = compact.match(/export const (\w+)/)?.[1] ?? '';
			const original = (asWritten as unknown as Record<string, Message>)[exported];
			const rewritten = evaluated(compact);
			for (const locale of locales)
				if (original(inputs, { locale }) !== rewritten(inputs, { locale })) different.push(`${name} ${locale}`);
		}
		expect(different).toEqual([]);
		expect(left.length).toBeLessThan(files.length * 0.01);
	});

	it('leaves a message of another shape or another order of languages alone', () => {
		const code = readFileSync(`${MESSAGES}nav_home.js`, 'utf8');
		expect(compactMessage(code, [...locales].reverse())).toBeUndefined();
		expect(compactMessage(code.replace('return ru_', 'return registry.plural() || ru_'), locales)).toBeUndefined();
	});

	it('knows the languages of the project', () => {
		expect(inlang.locales).toEqual([...locales]);
	});
});
