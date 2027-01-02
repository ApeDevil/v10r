import { describe, expect, it } from 'vitest';
import { REGISTRY } from '../src/lib/server/patterns/registry.ts';
import { scorePatterns } from './search.ts';

describe('requests about open source', () => {
	it.each([
		['open source project', 'open-source-project'],
		['publish a private repository', 'open-source-project'],
		['which licence', 'licensing-by-part'],
		['GPL or MIT', 'licensing-by-part'],
		['hardware licence', 'licensing-by-part'],
		['prompt injection in issues', 'outside-contributions'],
	])('finds the right record first for "%s"', (request, expected) => {
		const [first] = scorePatterns(request, REGISTRY.patterns);
		expect(first).toMatchObject({ pattern: { id: expected } });
		expect(first.strength).not.toBe('weak');
	});

	it.each([
		'prompt injection',
		'prompt injection in tool results',
	])('leaves "%s" to the boundary inside an app', (request) => {
		const [first] = scorePatterns(request, REGISTRY.patterns);
		expect(first.pattern.id).toBe('untrusted-content-boundary');
	});
});
