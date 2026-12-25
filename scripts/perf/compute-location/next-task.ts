/** Lets waiting messages and input run; `setTimeout(0)` would add its 4 ms floor to every band. */
export const nextTask = () =>
	new Promise<void>((resume) => {
		const { port1, port2 } = new MessageChannel();
		port1.onmessage = () => {
			port1.close();
			resume();
		};
		port2.postMessage(null);
	});
