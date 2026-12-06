/**
 * Step admission against the real AI SDK loop (`streamText` with a mock model) and the real
 * budget arithmetic over a fake Redis: each step is reserved before its model call, settled to
 * the provider's report after it, refused without a model call once the budget is spent, and
 * kept at its estimate when the call fails. Nothing leaves the process.
 */
import { isStepCount, jsonSchema, streamText, tool } from 'ai';
import { MockLanguageModelV4, simulateReadableStream } from 'ai/test';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const fake = vi.hoisted(() => {
	const counts = new Map<string, number>();
	/** Whether the next pipelines fail, as an Upstash over its quota does. */
	const state = { failing: false };
	const pipeline = () => {
		const ops: Array<() => unknown> = [];
		const chain = {
			incrby: (key: string, n: number) => {
				ops.push(() => {
					const v = (counts.get(key) ?? 0) + n;
					counts.set(key, v);
					return v;
				});
				return chain;
			},
			decrby: (key: string, n: number) => {
				ops.push(() => {
					const v = (counts.get(key) ?? 0) - n;
					counts.set(key, v);
					return v;
				});
				return chain;
			},
			expire: () => {
				ops.push(() => 1);
				return chain;
			},
			exec: async () => {
				if (state.failing) throw new Error('ERR max requests limit exceeded');
				return ops.splice(0).map((op) => op());
			},
		};
		return chain;
	};
	return { counts, state, redis: { pipeline, mget: async () => [null, null] } };
});

vi.mock('$app/env', () => ({ dev: false }));
vi.mock('#lib/server/cache/index.ts', () => ({ redis: fake.redis }));

const { clearLocalSpend } = await import('./budget');
const { DAILY_TOKEN_CAP, OUTAGE_INSTANCE_TOKEN_CAP } = await import('./config');
const { AiError } = await import('./errors');
const { admittedSteps, createStepAdmission } = await import('./step-admission');

type StreamPart =
	Awaited<ReturnType<MockLanguageModelV4['doStream']>>['stream'] extends ReadableStream<infer Part> ? Part : never;

const today = new Date().toISOString().slice(0, 10);
const userKey = (id: string) => `ai:budget:${id}:${today}`;
const MAX_OUTPUT = 100;

function usage(input: number, output: number) {
	return {
		inputTokens: { total: input, noCache: input, cacheRead: undefined, cacheWrite: undefined },
		outputTokens: { total: output, text: output, reasoning: undefined },
		raw: undefined,
	};
}

/** Calls the tool on the first step, answers on the second; reports 10 + 5 tokens per step. */
function model(options: { fail?: boolean } = {}) {
	let step = 0;
	const calls = { count: 0 };
	const instance = new MockLanguageModelV4({
		doStream: async () => {
			calls.count++;
			if (options.fail) throw new Error('provider down');
			const chunks: StreamPart[] = [{ type: 'stream-start', warnings: [] }];
			if (step++ === 0) {
				chunks.push(
					{ type: 'tool-call', toolCallId: 'c1', toolName: 'lookup', input: '{}' },
					{ type: 'finish', finishReason: { unified: 'tool-calls', raw: 'tool-calls' }, usage: usage(10, 5) },
				);
			} else {
				chunks.push(
					{ type: 'text-start', id: 't' },
					{ type: 'text-delta', id: 't', delta: 'Answer.' },
					{ type: 'text-end', id: 't' },
					{ type: 'finish', finishReason: { unified: 'stop', raw: 'stop' }, usage: usage(10, 5) },
				);
			}
			return { stream: simulateReadableStream({ chunks }) };
		},
	});
	return { instance, calls };
}

const tools = {
	lookup: tool({
		description: 'look something up',
		inputSchema: jsonSchema<Record<string, never>>({ type: 'object', properties: {} }),
		execute: async () => ({ found: true }),
	}),
};

/** One turn as the orchestrator runs it: admitted steps, settled in `onStepEnd`. */
async function runTurn(budgetId: string, m: MockLanguageModelV4) {
	const admission = createStepAdmission({
		budgetId,
		instructions: 'Be brief.',
		toolCount: 1,
		maxOutputTokens: MAX_OUTPUT,
	});
	const result = streamText({
		model: m,
		prompt: 'find it',
		tools,
		maxRetries: 0,
		maxOutputTokens: MAX_OUTPUT,
		stopWhen: isStepCount(2),
		prepareStep: admittedSteps(admission),
		onStepEnd: async (step) => {
			await admission.settle(step.usage);
		},
		onError: () => {},
	});
	let failure: unknown;
	for await (const part of result.fullStream) if (part.type === 'error') failure = part.error;
	return { failure };
}

beforeEach(() => {
	fake.counts.clear();
	fake.state.failing = false;
	clearLocalSpend();
	vi.spyOn(console, 'error').mockImplementation(() => {});
});

describe('step admission', () => {
	it('reserves each step before its call and settles it to the reported usage', async () => {
		const m = model();
		const { failure } = await runTurn('user-1', m.instance);
		expect(failure).toBeUndefined();
		expect(m.calls.count).toBe(2);
		// Two steps of 10 input + 5 output: the reservations settled to exactly what was reported.
		expect(fake.counts.get(userKey('user-1'))).toBe(30);
	});

	it('refuses a step past the budget before any model call, as a budget error', async () => {
		fake.counts.set(userKey('user-1'), DAILY_TOKEN_CAP - 10);
		const m = model();
		const { failure } = await runTurn('user-1', m.instance);
		expect(m.calls.count).toBe(0);
		expect(failure).toBeInstanceOf(AiError);
		expect((failure as InstanceType<typeof AiError>).kind).toBe('budget');
		expect(fake.counts.get(userKey('user-1'))).toBe(DAILY_TOKEN_CAP - 10);
	});

	it('admits a parallel burst only as far as the budget reaches', async () => {
		// Room for about three first-step reservations (each a few hundred tokens), not ten.
		const perStep = 400 + MAX_OUTPUT + 1;
		fake.counts.set(userKey('user-1'), DAILY_TOKEN_CAP - perStep * 3);
		const turns = Array.from({ length: 10 }, () => model());
		const results = await Promise.all(turns.map((t) => runTurn('user-1', t.instance)));
		const started = turns.filter((t) => t.calls.count > 0).length;
		expect(started).toBeGreaterThan(0);
		expect(started).toBeLessThanOrEqual(3);
		expect(results.filter((r) => r.failure instanceof AiError)).toHaveLength(10 - started);
		// Settled or refused, the account never passes its cap.
		expect(fake.counts.get(userKey('user-1'))).toBeLessThanOrEqual(DAILY_TOKEN_CAP);
	});

	it('keeps the estimate of a step whose provider call failed', async () => {
		const m = model({ fail: true });
		const { failure } = await runTurn('user-1', m.instance);
		expect(failure).toBeDefined();
		expect(m.calls.count).toBe(1);
		// Unknown usage is charged at the reservation: instructions, prompt, one tool, output cap.
		expect(fake.counts.get(userKey('user-1'))).toBeGreaterThanOrEqual(400 + MAX_OUTPUT);
	});

	it('admits chat on the instance count when the shared budget fails, within the outage allowance', async () => {
		fake.state.failing = true;
		const first = model();
		expect((await runTurn('user-1', first.instance)).failure).toBeUndefined();
		expect(first.calls.count).toBe(2);

		// Fill this instance's allowance to within 200 tokens; the next turn's first step is refused.
		const filler = createStepAdmission({
			budgetId: 'user-2',
			instructions: 'x'.repeat(3 * (OUTAGE_INSTANCE_TOKEN_CAP - 30 - 200)),
			toolCount: 0,
			maxOutputTokens: 0,
		});
		await filler.admit([]);
		const after = model();
		const { failure } = await runTurn('user-3', after.instance);
		expect(after.calls.count).toBe(0);
		expect(failure).toMatchObject({ kind: 'budget' });
	});
});
