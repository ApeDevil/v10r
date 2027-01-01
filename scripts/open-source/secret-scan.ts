import { basename, extname } from 'node:path';
import { lintSource } from '@secretlint/core';
import { presetCanary } from '@secretlint/core/builtin';
import type { GoingPublicFinding } from './going-public-finding.ts';

const SUPPRESSION_COMMENTS_OFF = [{ id: '@secretlint/secretlint-rule-filter-comments', disabled: true }];

const SCANNER_CONFIG = {
	rules: [{ id: '@secretlint/secretlint-rule-preset-canary', rule: presetCanary, rules: SUPPRESSION_COMMENTS_OFF }],
};

const NAMED_VALUE =
	/(?<![\w-])(?<name>[\w-]{0,64}(?:secret|token|passw(?:or)?d|passphrase|psk|api[_-]?key|private[_-]?key|access[_-]?key|credential)[\w-]{0,64})["']?(?:\s*(?:=>|[:=])\s*|\s+(?=["']))(?<quote>["'`]?)(?<value>[^\s"'`<>{}()$,;]{8,})(?<end>["'`]?)/gi;
const SETTING_LINE = /^\s*(?:export\s+|-\s+)?[\w.-]+\s*[:=]\s*[^\s"'`]+\s*$/;
const QUERY_SEPARATOR = /[?&]$/;
const READ_FROM_ELSEWHERE = /^(?:process\.env|import\.meta|os\.environ|secrets)\./;
const PASSWORD_NAME = /passw(?:or)?d|passphrase|psk/i;
const PLACEHOLDER = /example|placeholder|change[_-]?me|your[_-]|dummy|xxxx|\*\*\*|\.\.\./i;
const MIN_TOKEN_LENGTH = 16;
const MIN_TOKEN_ENTROPY_BITS = 3.5;

function entropyBits(value: string): number {
	const counts = new Map<string, number>();
	for (const character of value) counts.set(character, (counts.get(character) ?? 0) + 1);
	return [...counts.values()].reduce((bits, count) => {
		const share = count / value.length;
		return bits - share * Math.log2(share);
	}, 0);
}

function looksLikeSecret(name: string, value: string, quoted: boolean): boolean {
	if (PLACEHOLDER.test(value) || READ_FROM_ELSEWHERE.test(value) || !/\d/.test(value) || !/[a-z]/i.test(value))
		return false;
	if (quoted && PASSWORD_NAME.test(name)) return true;
	return value.length >= MIN_TOKEN_LENGTH && entropyBits(value) >= MIN_TOKEN_ENTROPY_BITS;
}

function namedValueFindings(path: string, text: string): GoingPublicFinding[] {
	return text.split('\n').flatMap((content, index) =>
		[...content.matchAll(NAMED_VALUE)]
			.filter(({ groups, index: start }) => {
				const { name = '', quote = '', value = '', end = '' } = groups ?? {};
				const quoted = quote !== '' && quote === end;
				const isLiteral = quoted || SETTING_LINE.test(content) || QUERY_SEPARATOR.test(content.slice(0, start));
				return isLiteral && looksLikeSecret(name, value, quoted);
			})
			.map(() => ({ kind: 'secret' as const, path, line: index + 1, rule: 'named-value' })),
	);
}

export async function findSecrets(path: string, text: string): Promise<GoingPublicFinding[]> {
	const { messages } = await lintSource({
		source: { content: text, filePath: path, ext: extname(basename(path)), contentType: 'text' },
		options: { config: SCANNER_CONFIG, maskSecrets: true },
	});
	const scanned = new Map<string, GoingPublicFinding>();
	for (const { ruleId, messageId, loc } of messages) {
		const kind = ruleId.endsWith('-privatekey') ? 'private-key' : 'secret';
		const line = loc.start.line;
		scanned.set(`${line}:${messageId}`, { kind, path, line, rule: messageId });
	}
	const scannedLines = new Set([...scanned.values()].map(({ line }) => line));
	return [...scanned.values(), ...namedValueFindings(path, text).filter(({ line }) => !scannedLines.has(line))];
}
