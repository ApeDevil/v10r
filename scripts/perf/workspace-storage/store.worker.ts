import { performJob, type StoreJob } from './store-job.ts';

self.onmessage = async ({ data }: MessageEvent<StoreJob>) => {
	try {
		self.postMessage({ done: await performJob(data) });
	} catch (error) {
		self.postMessage({ failed: String(error) });
	}
};
