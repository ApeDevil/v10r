import { defineConfig, type Plugin } from 'vite';

function recordBuildMode(): Plugin {
	let mode = '';
	return {
		name: 'record-build-mode',
		configResolved: (config) => {
			mode = config.isProduction ? config.mode : 'development';
		},
		generateBundle() {
			this.emitFile({ type: 'asset', fileName: 'build-mode.txt', source: mode });
		},
	};
}

export default defineConfig({
	build: { rollupOptions: { input: ['index.html', 'article.html', 'map.html'] } },
	plugins: [recordBuildMode()],
});
