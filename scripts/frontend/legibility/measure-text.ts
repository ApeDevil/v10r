/** One text whose colour stands too close to what is painted behind it. */
export interface FaintText {
	look: string;
	ratio: number;
	text: string;
	element: string;
}

export interface PageMeasurement {
	measured: number;
	/** Texts over a picture or a gradient: their contrast has no single value. */
	overImages: number;
	faint: FaintText[];
}

/**
 * Runs inside the page, so it can use nothing from this module's scope. Switches the open page
 * through every look and returns each text painted below `minimum`.
 */
export function measureText({ palettes, minimum }: { palettes: readonly string[]; minimum: number }): PageMeasurement {
	type Paint = [red: number, green: number, blue: number, alpha: number];
	const root = document.documentElement;
	const canvas = document.createElement('canvas');
	canvas.width = canvas.height = 1;
	const pen = canvas.getContext('2d', { willReadFrequently: true }) as CanvasRenderingContext2D;
	const paints = new Map<string, Paint>();

	function paintOf(value: string): Paint {
		const known = paints.get(value);
		if (known) return known;
		const alphaText = /\/\s*([\d.]+)\s*\)$/.exec(value) ?? /^rgba\([^)]*,\s*([\d.]+)\)$/.exec(value);
		const alpha = value === 'transparent' || value === 'none' ? 0 : alphaText ? Number(alphaText[1]) : 1;
		const opaque = alphaText ? value.replace(/\/\s*[\d.]+\s*\)$/, ')').replace(/,\s*[\d.]+\)$/, ', 1)') : value;
		pen.fillStyle = '#000';
		pen.fillStyle = opaque;
		pen.fillRect(0, 0, 1, 1);
		const [red, green, blue] = pen.getImageData(0, 0, 1, 1).data;
		const paint: Paint = [red / 255, green / 255, blue / 255, alpha];
		paints.set(value, paint);
		return paint;
	}

	const over = (top: Paint, bottom: Paint, share = top[3]): Paint => [
		top[0] * share + bottom[0] * (1 - share),
		top[1] * share + bottom[1] * (1 - share),
		top[2] * share + bottom[2] * (1 - share),
		1,
	];
	const linear = (channel: number) => (channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4);
	const luminance = ([red, green, blue]: Paint) =>
		0.2126 * linear(red) + 0.7152 * linear(green) + 0.0722 * linear(blue);

	function contrast(first: Paint, second: Paint): number {
		const [dark, light] = [luminance(first), luminance(second)].sort((a, b) => a - b);
		return (light + 0.05) / (dark + 0.05);
	}

	const DISABLED = ':disabled, [aria-disabled="true"], [data-disabled], [inert]';
	function isDisabled(element: Element): boolean {
		if (element.closest(DISABLED)) return true;
		const label = element.closest('label');
		return Boolean(label?.control?.matches(DISABLED));
	}

	function describe(element: Element): string {
		const own = (node: Element) =>
			`${node.localName}${[...node.classList]
				.filter((name) => !/^(s|svelte)-/.test(name))
				.slice(0, 4)
				.map((name) => `.${name}`)
				.join('')}`;
		return [element.parentElement, element]
			.filter((node) => node !== null)
			.map(own)
			.join(' > ');
	}

	/** What an SVG label stands on: the last filled shape drawn before it that holds its middle. */
	function shapeBehind(label: SVGElement): Element | null {
		const box = label.getBoundingClientRect();
		const x = box.x + box.width / 2;
		const y = box.y + box.height / 2;
		let found: Element | null = null;
		for (const shape of label.ownerSVGElement?.querySelectorAll('rect, circle, ellipse, polygon, path') ?? []) {
			if (!(shape.compareDocumentPosition(label) & Node.DOCUMENT_POSITION_FOLLOWING)) continue;
			if (shape.closest('defs, clipPath, mask, marker')) continue;
			const area = shape.getBoundingClientRect();
			if (x < area.left || x > area.right || y < area.top || y > area.bottom) continue;
			const geometry = shape as SVGGeometryElement;
			const matrix = geometry.getScreenCTM();
			if (!matrix || !geometry.isPointInFill(new DOMPoint(x, y).matrixTransform(matrix.inverse()))) continue;
			if (paintOf(getComputedStyle(shape).fill)[3] > 0) found = shape;
		}
		return found;
	}

	interface Specimen {
		element: Element;
		text: string;
		pseudo?: '::placeholder';
		shape: Element | null;
	}

	function specimens(): Specimen[] {
		const found: Specimen[] = [];
		const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
		const range = document.createRange();
		while (walker.nextNode()) {
			const text = walker.currentNode.textContent?.trim();
			const element = walker.currentNode.parentElement;
			if (!text || !/[\p{L}\p{N}]/u.test(text) || !element) continue;
			if (element.closest('script, style, noscript, template, title, option, [data-ornament]')) continue;
			if (!element.checkVisibility({ opacityProperty: true, visibilityProperty: true }) || isDisabled(element))
				continue;
			range.selectNodeContents(walker.currentNode);
			const box = range.getBoundingClientRect();
			if (box.width < 2 || box.height < 2) continue;
			let hidden = false;
			for (let node: Element | null = element; node && !hidden; node = node.parentElement) {
				const style = getComputedStyle(node);
				hidden =
					(style.position === 'absolute' && (node as HTMLElement).offsetWidth <= 1) || style.clipPath === 'inset(50%)';
			}
			if (hidden) continue;
			const svg = element instanceof SVGElement;
			found.push({ element, text: text.slice(0, 60), shape: svg ? shapeBehind(element) : null });
		}
		for (const field of document.querySelectorAll<HTMLInputElement>('input, textarea')) {
			if (!field.checkVisibility({ opacityProperty: true, visibilityProperty: true }) || isDisabled(field)) continue;
			if (/^(checkbox|radio|range|color|file|hidden)$/.test(field.type) || field.offsetWidth < 2) continue;
			if (field.value) found.push({ element: field, text: field.value.slice(0, 60), shape: null });
			else if (field.placeholder)
				found.push({ element: field, text: field.placeholder.slice(0, 60), pseudo: '::placeholder', shape: null });
		}
		return found;
	}

	/** The text's colour and what is behind it, as painted: every fill and every group opacity counts. */
	function painted(specimen: Specimen): { text: Paint; behind: Paint } | null {
		const chain: Element[] = [];
		for (let node: Element | null = specimen.element; node; node = node.parentElement) chain.unshift(node);
		const own = getComputedStyle(specimen.element, specimen.pseudo);
		if (own.webkitBackgroundClip === 'text') return null;
		const svg = specimen.element instanceof SVGElement;
		const color = paintOf(svg ? own.fill : own.webkitTextFillColor);

		function descend(index: number, base: Paint): { text: Paint; behind: Paint } | null {
			if (index === chain.length) {
				let behind = base;
				if (specimen.shape) {
					const shape = getComputedStyle(specimen.shape);
					const fill = paintOf(shape.fill);
					behind = over(fill, base, fill[3] * Number(shape.fillOpacity) * Number(shape.opacity));
				}
				const share = color[3] * (svg ? Number(own.fillOpacity) : 1) * (specimen.pseudo ? Number(own.opacity) : 1);
				return { text: over(color, behind, share), behind };
			}
			const style = getComputedStyle(chain[index]);
			const fill = paintOf(style.backgroundColor);
			const pictured = style.backgroundImage !== 'none' && fill[3] === 0;
			const inner = descend(index + 1, over(fill, base));
			if (!inner || (pictured && !backgroundBelow(index))) return null;
			const opacity = Number(style.opacity);
			return { text: over(inner.text, base, opacity), behind: over(inner.behind, base, opacity) };
		}
		const backgroundBelow = (index: number) =>
			chain.slice(index + 1).some((node) => paintOf(getComputedStyle(node).backgroundColor)[3] === 1);
		return descend(0, [1, 1, 1, 1]);
	}

	for (const animation of document.getAnimations()) {
		if (animation.timeline !== document.timeline) continue;
		if (animation.effect?.getComputedTiming().endTime === Number.POSITIVE_INFINITY) animation.cancel();
		else animation.finish();
	}
	const still = document.createElement('style');
	still.textContent = '*, *::before, *::after, *::placeholder { transition: none !important; }';
	document.head.append(still);

	const faint: FaintText[] = [];
	let measured = 0;
	let overImages = 0;
	const texts = specimens();
	for (const theme of ['light', 'dark']) {
		root.classList.toggle('dark', theme === 'dark');
		for (const palette of palettes) {
			root.dataset.palette = palette;
			for (const specimen of texts) {
				const result = painted(specimen);
				if (!result) {
					overImages += 1;
					continue;
				}
				measured += 1;
				const ratio = contrast(result.text, result.behind);
				if (ratio < minimum)
					faint.push({
						look: `${palette} ${theme}`,
						ratio: Math.floor(ratio * 100) / 100,
						text: specimen.text,
						element: describe(specimen.element) + (specimen.pseudo ?? ''),
					});
			}
		}
	}
	return { measured, overImages, faint };
}
