import { createRawSnippet } from 'svelte';
import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import VirtualList from './VirtualList.svelte';

const row = createRawSnippet<[string, number]>((item) => ({ render: () => `<span>${item()}</span>` }));

function rendered(items: string[]): string {
	return render(VirtualList as never, { props: { items, itemHeight: 40, label: 'Rows', row } as never }).body;
}

describe('VirtualList before its viewport is measured', () => {
	it('names no active row, because none exists yet', () => {
		const html = rendered(Array.from({ length: 10_000 }, (_, i) => `row ${i}`));
		expect(html).toContain('role="listbox"');
		expect(html).not.toContain('role="option"');
		expect(html).not.toContain('aria-activedescendant');
	});

	it('reserves the full data height, so the page does not move when the rows arrive', () => {
		expect(rendered(Array.from({ length: 10_000 }, () => 'x'))).toContain('height: 400000px');
		expect(rendered([])).toContain('height: 0px');
	});
});
