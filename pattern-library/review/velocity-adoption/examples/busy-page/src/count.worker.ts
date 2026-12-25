import { count } from './count';

addEventListener('message', async ({ data }: MessageEvent<File>) => {
	try {
		postMessage({ counted: await count(data) });
	} catch (error) {
		postMessage({ reason: error instanceof TypeError ? 'The file is not UTF-8 text.' : 'The file could not be read.' });
	}
});
