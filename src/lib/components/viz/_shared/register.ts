/**
 * Chart.js selective registration helpers.
 * Each chart type registers only the components it needs for tree-shaking.
 */

type ChartJs = typeof import('chart.js').Chart;

function ready(Chart: ChartJs, ...parts: Parameters<ChartJs['register']>) {
	Chart.register(...parts);
	if (matchMedia('(prefers-reduced-motion: reduce)').matches) Chart.defaults.animation = false;
	return Chart;
}

export async function registerBarChart() {
	const { Chart, BarController, CategoryScale, LinearScale, BarElement, Tooltip, Legend } = await import('chart.js');

	return ready(Chart, BarController, CategoryScale, LinearScale, BarElement, Tooltip, Legend);
}

export async function registerLineChart() {
	const { Chart, LineController, CategoryScale, LinearScale, PointElement, LineElement, Tooltip, Legend, Filler } =
		await import('chart.js');

	return ready(Chart, LineController, CategoryScale, LinearScale, PointElement, LineElement, Tooltip, Legend, Filler);
}

export async function registerPieChart() {
	const { Chart, PieController, DoughnutController, ArcElement, Tooltip, Legend } = await import('chart.js');

	return ready(Chart, PieController, DoughnutController, ArcElement, Tooltip, Legend);
}

export async function registerScatterChart() {
	const { Chart, ScatterController, LinearScale, PointElement, Tooltip, Legend } = await import('chart.js');

	return ready(Chart, ScatterController, LinearScale, PointElement, Tooltip, Legend);
}

export async function registerRadarChart() {
	const { Chart, RadarController, RadialLinearScale, PointElement, LineElement, Filler, Tooltip, Legend } =
		await import('chart.js');

	return ready(Chart, RadarController, RadialLinearScale, PointElement, LineElement, Filler, Tooltip, Legend);
}

export async function registerBubbleChart() {
	const { Chart, BubbleController, LinearScale, PointElement, Tooltip, Legend } = await import('chart.js');

	return ready(Chart, BubbleController, LinearScale, PointElement, Tooltip, Legend);
}
