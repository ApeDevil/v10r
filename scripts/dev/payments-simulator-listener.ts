import { createServer, type Socket } from 'node:net';
import { loadEnv, type Plugin } from 'vite';
import {
	SIMULATOR_LISTENER_HEADER,
	simulatorListenAddress,
	simulatorListenerSecret,
} from '../../src/lib/server/payments/simulator-listener.ts';

export function paymentsSimulatorListener(): Plugin {
	return {
		name: 'v10r:payments-simulator-listener',
		apply: 'serve',
		configureServer(server) {
			const httpServer = server.httpServer;
			if (!httpServer) return;
			const listenerSockets = new WeakSet<Socket>();
			server.middlewares.use((request, _response, next) => {
				delete request.headers[SIMULATOR_LISTENER_HEADER];
				if (listenerSockets.has(request.socket as Socket)) {
					request.headers[SIMULATOR_LISTENER_HEADER] = simulatorListenerSecret();
				}
				next();
			});

			const fileEnv = loadEnv(server.config.mode, server.config.envDir || process.cwd(), '');
			const read = (name: string) => process.env[name] ?? fileEnv[name];
			if (read('PAYMENTS_SURFACE') !== 'simulator') return;

			const { host, port } = simulatorListenAddress(read('PAYMENTS_SIMULATOR_LISTEN'));
			const logger = server.config.logger;
			const listener = createServer((socket) => {
				listenerSockets.add(socket);
				httpServer.emit('connection', socket);
			});
			listener.on('error', (failure) => {
				logger.warn(
					`Payments simulator listener ${host}:${port} not started (${failure.message}); the simulator stays closed.`,
				);
			});
			listener.listen(port, host, () => {
				logger.info(`Payments simulator (this machine only): http://localhost:${port}/payments-simulator`);
			});
			httpServer.once('close', () => listener.close());
		},
	};
}
