import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import LogoHero from './LogoHero.svelte';

describe('LogoHero in the server document', () => {
	it('paints from the document: the drawing is inline, not a mask to discover later', () => {
		const html = render(LogoHero).body;
		expect(html).toContain('<svg');
		expect(html).toContain('<path');
		expect(html).not.toContain('logo-hero-mask');
		expect(html).toContain('--logo-mask');
	});

	it('hides the decoration from assistive technology', () => {
		expect(render(LogoHero).body).toContain('aria-hidden="true"');
	});
});
