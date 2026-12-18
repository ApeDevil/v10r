// The process view: stations in a row as an SVG drawing. CSS in look.css moves the token
// and colours the stations; this file only draws them and sets classes.
(() => {
	const SVG = 'http://www.w3.org/2000/svg';
	const BOX_W = 190;
	const BOX_H = 140;
	const GAP = 70;
	const MARGIN = 40;
	const TOP = 70;

	function el(name, attributes, parent) {
		const node = document.createElementNS(SVG, name);
		for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, String(value));
		if (parent) parent.appendChild(node);
		return node;
	}

	function create(container, content) {
		const stations = content.stations;
		const width = MARGIN * 2 + stations.length * BOX_W + (stations.length - 1) * GAP;
		const height = TOP + BOX_H + 60;
		const svg = el('svg', { viewBox: `0 0 ${width} ${height}`, role: 'img', 'aria-label': content.title });
		const defs = el('defs', {}, svg);
		const marker = el(
			'marker',
			{ id: 'arrowhead', viewBox: '0 0 10 10', refX: 9, refY: 5, markerWidth: 7, markerHeight: 7, orient: 'auto' },
			defs,
		);
		el('path', { d: 'M0,0 L10,5 L0,10 z' }, marker);

		const centre = new Map();
		const groups = new Map();
		stations.forEach((station, i) => {
			const x = MARGIN + i * (BOX_W + GAP);
			centre.set(station.id, x + BOX_W / 2);
			if (i > 0) {
				el('line', { class: 'arrow', x1: x - GAP + 6, y1: TOP + BOX_H / 2, x2: x - 6, y2: TOP + BOX_H / 2 }, svg);
			}
			const group = el('g', { class: 'station', 'data-station': station.id }, svg);
			el('rect', { x, y: TOP, width: BOX_W, height: BOX_H, rx: 14 }, group);
			if (station.icon) {
				el('image', { href: station.icon, x: x + BOX_W / 2 - 34, y: TOP + 14, width: 68, height: 68 }, group);
			}
			const label = el('text', { x: x + BOX_W / 2, y: TOP + BOX_H - 22 }, group);
			label.textContent = station.label;
			const tick = el('g', { class: 'tick' }, group);
			el('circle', { cx: x + BOX_W - 8, cy: TOP + 8, r: 13 }, tick);
			el(
				'path',
				{ d: `M${x + BOX_W - 15},${TOP + 8} l5,5 l9,-10`, stroke: '#fff', 'stroke-width': 3, fill: 'none' },
				tick,
			);
			groups.set(station.id, group);
		});

		const token = el('g', { class: 'token' }, svg);
		el('circle', { cx: 0, cy: TOP - 30, r: 20 }, token);
		if (content.token?.icon)
			el('image', { href: content.token.icon, x: -15, y: TOP - 45, width: 30, height: 30 }, token);
		container.appendChild(svg);

		function show(index) {
			const steps = content.steps;
			const visited = new Set(steps.slice(0, index).map((step) => step.station));
			const current = steps[index]?.station;
			for (const [id, group] of groups) {
				group.classList.toggle('is-active', id === current);
				group.classList.toggle('is-done', visited.has(id) && id !== current);
			}
			const x = centre.get(current) ?? centre.values().next().value;
			token.style.transform = `translateX(${x}px)`;
		}

		// How big each label is on screen right now, and whether it fits its box.
		function measureLabels() {
			const scale = svg.getBoundingClientRect().width / width || 0;
			return stations.map((station) => {
				const label = groups.get(station.id).querySelector('text');
				const textWidth = label.getComputedTextLength();
				const fontSize = Number.parseFloat(getComputedStyle(label).fontSize);
				return { id: station.id, label: station.label, fits: textWidth <= BOX_W - 16, pixels: fontSize * scale };
			});
		}

		return { show, measureLabels };
	}

	window.ProcessView = { create };
})();
