/**
 * COMPONENT-FIRST GATE (Stage 8D).
 *
 * CLAUDE.md: never use a raw `<button>`, `<input>`, `<select>` or `<textarea>` when a
 * `#lib/components/` component exists. This gate makes that rule executable: every native control
 * outside the primitive layer must have a disposition in `component-first.exceptions.ts`, and an
 * entry whose control is gone fails as stale. The scanner is the Svelte parser
 * (`native-controls.ts`), so comments, strings and code samples never count.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';
import { COMPONENT_FIRST_EXCEPTIONS } from './component-first.exceptions';
import { type NativeControl, nativeControls } from './native-controls';

const ROOT = process.cwd();

function* svelteFiles(dir: string): Generator<string> {
	for (const entry of readdirSync(dir, { withFileTypes: true })) {
		const path = join(dir, entry.name);
		if (entry.isDirectory()) yield* svelteFiles(path);
		else if (entry.name.endsWith('.svelte')) yield path;
	}
}

const controls: NativeControl[] = [...svelteFiles(join(ROOT, 'src'))].flatMap((path) =>
	nativeControls(readFileSync(path, 'utf8'), relative(ROOT, path)),
);
const listed = controls.filter((c) => !c.allowed);

const isDesk = (file: string) => file.startsWith('src/lib/components/desk/') || /\/desk\//.test(file);

describe('component-first gate', () => {
	it('scans the tree (a scanner that finds nothing is broken, not clean)', () => {
		expect(controls.length).toBeGreaterThan(100);
	});

	it('every native control outside the primitive layer has a disposition', () => {
		const undecided = listed
			.filter((c) => !(c.id in COMPONENT_FIRST_EXCEPTIONS))
			.map((c) => `${c.file}:${c.line} <${c.signature}> — use a #lib/components/ component, or add ${c.id}`);
		expect(undecided).toEqual([]);
	});

	it('no stale entries: every exception names a control that still exists', () => {
		const present = new Set(listed.map((c) => c.id));
		const stale = Object.keys(COMPONENT_FIRST_EXCEPTIONS).filter((id) => !present.has(id));
		expect(stale).toEqual([]);
	});

	it('the desk disposition is used only under Desk paths, and every entry says why', () => {
		for (const [id, entry] of Object.entries(COMPONENT_FIRST_EXCEPTIONS)) {
			const file = id.split('::')[0];
			if (entry.disposition === 'desk') expect(isDesk(file), id).toBe(true);
			expect(entry.why.length, id).toBeGreaterThan(20);
		}
	});
});

describe('native-controls scanner', () => {
	const scan = (source: string, file = 'src/routes/x/+page.svelte') => nativeControls(source, file);

	it('finds native controls and ARIA widgets (positive controls)', () => {
		const found = scan(`
<button onclick={go}>Go</button>
<input type="file" accept="image/*" />
<select bind:value={v}><option>a</option></select>
<textarea></textarea>
<div role="slider" tabindex="0"></div>
<span contenteditable="true"></span>
{#if open}<button
	type="button"
	onclick={close}>x</button>{/if}`);
		expect(found.map((c) => c.signature)).toEqual([
			'button',
			'input[type=file]',
			'select',
			'textarea',
			'div[role=slider]',
			'span[contenteditable]',
			'button',
		]);
		expect(found.every((c) => !c.allowed)).toBe(true);
	});

	it('ignores comments, strings and code samples (negative controls)', () => {
		const found = scan(`
<script lang="ts">
const sample = '<button>not a control</button>';
// <input type="text" />
</script>
<!-- <button>commented</button> -->
<pre><code>{'<select></select>'}</code></pre>
<p>Use a &lt;button&gt; here.</p>`);
		expect(found).toEqual([]);
	});

	it('allows hidden inputs, headless trigger children and the primitive layer', () => {
		expect(scan('<input type="hidden" name="id" value={id} />')[0].allowed).toBe('hidden-input');
		expect(
			scan('<Tooltip.Trigger>{#snippet child({ props })}<button {...props}>i</button>{/snippet}</Tooltip.Trigger>')[0]
				.allowed,
		).toBe('headless-trigger-child');
		expect(scan('<button>b</button>', 'src/lib/components/primitives/button/Button.svelte')[0].allowed).toBe(
			'primitive',
		);
	});

	it('keeps an identity across restyling and line moves, and changes it when behaviour changes', () => {
		const a = scan('<button class="a" onclick={save}>Save</button>')[0];
		const moved = scan(
			'\n\n<p>intro</p>\n<button class="b big" style="color: var(--x)" onclick={save}>Save</button>',
		)[0];
		const changed = scan('<button class="a" onclick={remove}>Save</button>')[0];
		expect(moved.id).toBe(a.id);
		expect(moved.line).not.toBe(a.line);
		expect(changed.id).not.toBe(a.id);
	});

	it('gives identical controls distinct ordinals', () => {
		const found = scan('<button onclick={go}>a</button><button onclick={go}>b</button>');
		expect(found[0].id).not.toBe(found[1].id);
		expect(found[1].id.endsWith('#2')).toBe(true);
	});

	it('throws on a parse error instead of reporting none', () => {
		expect(() => scan('<button>')).toThrow();
	});
});
