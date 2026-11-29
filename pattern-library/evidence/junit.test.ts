/** `bun test` JUnit → reported modules (POE Slice 6), on bun 1.4's actual output shape. */
import { describe, expect, it } from 'vitest';
import { aggregate } from './aggregate.ts';
import { modulesFromJunit } from './junit.ts';

const XML = `<?xml version="1.0" encoding="UTF-8"?>
<testsuites name="bun test" tests="5" assertions="2" failures="1" skipped="2" time="0.009">
  <testsuite name="x.test.ts" file="x.test.ts" tests="5">
    <testsuite name="outer" file="x.test.ts" line="2" tests="5">
      <testsuite name="inner &amp; more" file="x.test.ts" line="2" tests="5">
        <testcase name="ok" classname="inner &gt; outer" time="0.0001" file="x.test.ts" line="2" assertions="0" />
        <testcase name="bad" classname="inner &gt; outer" time="0.005" file="x.test.ts" line="2" assertions="1">
          <failure type="AssertionError" message="expect(received).toBe(expected)&#10;&#10;Expected: 2">AssertionError</failure>
        </testcase>
        <testcase name="sk" classname="inner &gt; outer" time="0" file="x.test.ts" line="2" assertions="0">
          <skipped />
        </testcase>
        <testcase name="td" classname="inner &gt; outer" time="0" file="x.test.ts" line="2" assertions="0">
          <skipped message="TODO" />
        </testcase>
      </testsuite>
    </testsuite>
    <testcase name="top level" classname="" time="0" file="x.test.ts" line="9" assertions="1" />
  </testsuite>
</testsuites>`;

describe('modulesFromJunit', () => {
	const [module] = modulesFromJunit(XML, 'mcp');

	it('maps the file under its base directory, as the registry spells it', () => {
		expect(module.file).toBe('mcp/x.test.ts');
		expect(module.environments).toEqual(['bun']);
	});

	it('keeps the describe chain as the suite path and decodes entities', () => {
		expect(module.tests.map((test) => test.path.join(' > '))).toEqual([
			'outer > inner & more > ok',
			'outer > inner & more > bad',
			'outer > inner & more > sk',
			'outer > inner & more > td',
			'top level',
		]);
	});

	it('keeps failures, skips and todos apart from passes', () => {
		expect(module.tests.map((test) => [test.state, test.mode])).toEqual([
			['passed', 'run'],
			['failed', 'run'],
			['skipped', 'skip'],
			['skipped', 'todo'],
			['passed', 'run'],
		]);
		expect(module.tests[1].errors).toEqual(['expect(received).toBe(expected)']);
	});

	it('aggregates like any other lane: a selection with a failure is failed, a clean one passed', () => {
		const run = { interrupted: false, unhandledErrors: [] };
		expect(aggregate(module, ['outer > inner & more'], run).result).toBe('failed');
		expect(aggregate(module, ['top level'], run).result).toBe('passed');
	});
});
