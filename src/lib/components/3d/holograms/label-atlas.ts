import type { Hologram, LabelIcon, LabelLook } from '#lib/holograms/hologram-talk.ts';

const PIXELS_PER_UNIT = 1150;
const ATLAS_WIDTH = 2048;
const PADDING = 14;

export interface LabelSprite {
	hologram: number;
	width: number;
	height: number;
	centerX: number;
	u: readonly [number, number];
	v: readonly [number, number];
}

export interface LabelAtlas {
	canvas: HTMLCanvasElement;
	sprites: readonly LabelSprite[];
}

type Ink = CanvasRenderingContext2D;

const line = (ink: Ink, ...points: readonly (readonly [number, number])[]) => {
	ink.beginPath();
	for (const [i, [x, y]] of points.entries()) i === 0 ? ink.moveTo(x, y) : ink.lineTo(x, y);
	ink.stroke();
};
const ring = (ink: Ink, x: number, y: number, r: number, filled = false) => {
	ink.beginPath();
	ink.arc(x, y, r, 0, Math.PI * 2);
	filled ? ink.fill() : ink.stroke();
};

const ICONS: Record<LabelIcon, (ink: Ink) => void> = {
	chart: (ink) => {
		for (const [i, h] of [0.24, 0.42, 0.6, 0.82].entries()) ink.fillRect(-0.42 + i * 0.225, 0.4 - h, 0.15, h);
	},
	map: (ink) => {
		ink.beginPath();
		ink.arc(0, -0.13, 0.27, Math.PI * 0.86, Math.PI * 0.14);
		ink.lineTo(0, 0.44);
		ink.closePath();
		ink.stroke();
		ring(ink, 0, -0.13, 0.09, true);
	},
	sheet: (ink) => {
		ink.strokeRect(-0.38, -0.34, 0.76, 0.68);
		line(ink, [-0.38, -0.1], [0.38, -0.1]);
		line(ink, [-0.38, 0.12], [0.38, 0.12]);
		line(ink, [-0.1, -0.34], [-0.1, 0.34]);
	},
	note: (ink) => {
		line(ink, [-0.3, -0.4], [0.12, -0.4], [0.3, -0.2], [0.3, 0.4], [-0.3, 0.4], [-0.3, -0.4]);
		line(ink, [-0.15, -0.04], [0.15, -0.04]);
		line(ink, [-0.15, 0.17], [0.08, 0.17]);
	},
	search: (ink) => {
		ring(ink, -0.07, -0.07, 0.26);
		line(ink, [0.13, 0.13], [0.38, 0.38]);
	},
	dots: (ink) => {
		for (const x of [-0.3, 0, 0.3]) ring(ink, x, 0, 0.08, true);
	},
	lights: (ink) => {
		for (const x of [-0.33, 0, 0.33]) ring(ink, x, 0, 0.12, true);
	},
	reopen: (ink) => {
		ink.beginPath();
		ink.arc(0, 0.02, 0.3, -Math.PI * 0.32, Math.PI * 1.28);
		ink.stroke();
		ink.beginPath();
		ink.moveTo(-0.36, -0.42);
		ink.lineTo(-0.02, -0.3);
		ink.lineTo(-0.28, -0.04);
		ink.closePath();
		ink.fill();
	},
	check: (ink) => line(ink, [-0.34, 0.02], [-0.08, 0.28], [0.36, -0.26]),
};

const FONT_STYLE: Record<LabelLook, (size: number, family: string) => string> = {
	name: (size, family) => `600 ${size}px ${family}`,
	title: (size, family) => `700 ${size}px ${family}`,
	remark: (size, family) => `italic 500 ${size}px ${family}`,
};

interface Entry {
	hologram: number;
	width: number;
	height: number;
	centerX: number;
	paint: (ink: Ink) => void;
}

function entryOf(ink: Ink, { shape }: Hologram, hologram: number, family: string): Entry | undefined {
	if (shape.kind === 'icon') {
		const size = shape.size * PIXELS_PER_UNIT;
		return {
			hologram,
			width: size,
			height: size,
			centerX: 0,
			paint: (on) => {
				on.translate(size / 2, size / 2);
				on.scale(size, size);
				on.lineWidth = 0.075;
				on.lineCap = 'round';
				on.lineJoin = 'round';
				ICONS[shape.icon](on);
			},
		};
	}
	if (shape.kind !== 'label') return undefined;
	const wanted = shape.height * PIXELS_PER_UNIT;
	ink.font = FONT_STYLE[shape.look](wanted, family);
	const room = shape.maxWidth * PIXELS_PER_UNIT;
	const size = Math.min(wanted, (wanted * room) / ink.measureText(shape.text).width);
	ink.font = FONT_STYLE[shape.look](size, family);
	const width = ink.measureText(shape.text).width + size * 0.12;
	return {
		hologram,
		width,
		height: size * 1.32,
		centerX: shape.align === 'left' ? width / 2 / PIXELS_PER_UNIT : 0,
		paint: (on) => {
			on.font = FONT_STYLE[shape.look](size, family);
			on.textBaseline = 'middle';
			on.fillText(shape.text, 0, size * 0.69);
		},
	};
}

export function printLabels(holograms: readonly Hologram[], family: string): LabelAtlas {
	const canvas = document.createElement('canvas');
	canvas.width = ATLAS_WIDTH;
	const measuring = canvas.getContext('2d') as Ink;
	const entries = holograms
		.map((hologram, i) => entryOf(measuring, hologram, i, family))
		.filter((entry) => entry !== undefined)
		.sort((a, b) => b.height - a.height);
	let [x, y, row] = [0, 0, 0];
	const placed = entries.map((entry) => {
		const [w, h] = [Math.ceil(entry.width) + PADDING * 2, Math.ceil(entry.height) + PADDING * 2];
		if (x + w > ATLAS_WIDTH) [x, y, row] = [0, y + row, 0];
		const spot = { entry, x, y, w, h };
		x += w;
		row = Math.max(row, h);
		return spot;
	});
	canvas.height = Math.max(1, y + row);
	const ink = canvas.getContext('2d') as Ink;
	ink.globalCompositeOperation = 'lighter';
	const print = (color: string, blur: number) => {
		for (const spot of placed) {
			ink.save();
			ink.filter = blur > 0 ? `blur(${blur}px)` : 'none';
			ink.fillStyle = color;
			ink.strokeStyle = color;
			ink.translate(spot.x + PADDING, spot.y + PADDING);
			spot.entry.paint(ink);
			ink.restore();
		}
	};
	ink.fillStyle = 'black';
	ink.fillRect(0, 0, canvas.width, canvas.height);
	print('red', 0);
	print('lime', 7);
	return {
		canvas,
		sprites: placed.map(({ entry, ...spot }) => ({
			hologram: entry.hologram,
			width: spot.w / PIXELS_PER_UNIT,
			height: spot.h / PIXELS_PER_UNIT,
			centerX: entry.centerX,
			u: [spot.x / canvas.width, (spot.x + spot.w) / canvas.width],
			v: [1 - (spot.y + spot.h) / canvas.height, 1 - spot.y / canvas.height],
		})),
	};
}
