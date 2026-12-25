const host = document.querySelector<HTMLElement>('#chart');

document.querySelector('#open-chart')?.addEventListener('click', async () => {
	if (!host) return;
	try {
		const { drawChart } = await import('./vendor/chart');
		drawChart(host, [3, 1, 4, 1, 5, 9, 2, 6]);
	} catch {
		host.textContent = 'The chart could not be loaded. Try again later.';
	}
});
