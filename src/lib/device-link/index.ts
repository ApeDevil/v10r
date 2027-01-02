import { type GarageProtection, SimulatedGarage } from './simulated-garage';
import wasmUrl from './wasm/device_link_bg.wasm?url';

export {
	type CommandName,
	GARAGE_PROTECTIONS,
	type GarageProtection,
	type GarageSnapshot,
	type GarageStep,
	type RadioMessage,
	type RefusalName,
	type SimulatedGarage,
} from './simulated-garage';

let ready: Promise<typeof import('./wasm/device_link.js')> | null = null;

function loadDeviceLink() {
	if (!ready) {
		ready = import('./wasm/device_link.js').then(async (link) => {
			await link.default({ module_or_path: wasmUrl });
			return link;
		});
		ready.catch(() => {
			ready = null;
		});
	}
	return ready;
}

/** Loads the Rust library on first use. Each garage holds WebAssembly memory until `close()`. */
export async function openSimulatedGarage(without: readonly GarageProtection[] = []): Promise<SimulatedGarage> {
	const link = await loadDeviceLink();
	return new SimulatedGarage(link, crypto.getRandomValues(new Uint8Array(32)), without);
}
