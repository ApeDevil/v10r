import { expect, rejection, runChecks, same, within } from './harness.mjs';
import { startStore } from './s3-stub.mjs';

const credentials = { bucket: 'pictures', accessKeyId: 'AKIDEXAMPLE', secretAccessKey: 'secret/Key+Example' };
const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(2000, 7)]);

async function withStore(module, use, options = {}) {
	const remote = await startStore({ ...credentials, ...options });
	try {
		await use(module.openStore({ endpoint: remote.endpoint, ...credentials }), remote);
	} finally {
		await remote.close();
	}
}

const upload = ({ url, headers }, body, changed = {}) => {
	const sent = new Headers({ ...headers, ...changed });
	sent.delete('content-length');
	sent.delete('host');
	return fetch(url, { method: 'PUT', headers: sent, body });
};
const ask = (store, key = 'a/one.png') => store.uploadUrl({ key, contentType: 'image/png', size: png.length });

runChecks('object-storage-adapter', ({ success, failure }) => {
	success('bytes go up and come back through signed addresses', async (module) =>
		withStore(module, async (store) => {
			const answer = await upload(await ask(store), png);
			same(answer.status, 200, 'upload');
			const back = await fetch(await store.downloadUrl('a/one.png'));
			same([back.status, back.headers.get('content-type')], [200, 'image/png'], 'download');
			expect(Buffer.from(await back.arrayBuffer()).equals(png), 'the bytes differ');
		}),
	);
	success('head tells key, size and type', async (module) =>
		withStore(module, async (store) => {
			await upload(await ask(store), png);
			const { key, size, contentType } = await store.head('a/one.png');
			same([key, size, contentType], ['a/one.png', png.length, 'image/png'], 'metadata');
		}),
	);
	success('a key with spaces, umlauts and signs works', async (module) =>
		withStore(module, async (store) => {
			const key = 'a/schöne Grüße (1)+2.png';
			same((await upload(await ask(store, key), png)).status, 200, 'upload');
			same((await store.head(key)).size, png.length, 'size');
			same((await fetch(await store.downloadUrl(key))).status, 200, 'download');
			same(await store.list('a/'), [key], 'list');
		}),
	);
	success('list follows every page', async (module) =>
		withStore(
			module,
			async (store, remote) => {
				for (let index = 0; index < 25; index++)
					remote.objects.set(`a/${String(index).padStart(2, '0')}`, { body: png, contentType: 'image/png' });
				remote.objects.set('b/other', { body: png, contentType: 'image/png' });
				const keys = await store.list('a/');
				same([keys.length, new Set(keys).size, keys.includes('b/other')], [25, 25, false], 'keys');
				same(await store.list('none/'), [], 'an empty prefix');
			},
			{ pageSize: 10 },
		),
	);
	success('a removed file is gone', async (module) =>
		withStore(module, async (store, remote) => {
			await upload(await ask(store), png);
			await store.remove('a/one.png');
			same(remote.objects.size, 0, 'objects');
		}),
	);
	failure('other bytes than announced are refused', async (module) =>
		withStore(module, async (store, remote) => {
			const larger = Buffer.alloc(png.length + 1);
			expect((await upload(await ask(store), larger)).status >= 400, 'a larger file was taken');
			expect(
				(await upload(await ask(store), png, { 'content-type': 'text/html' })).status >= 400,
				'another type was taken',
			);
			same(remote.objects.size, 0, 'objects');
		}),
	);
	failure('too large, empty or no image: limit, before anything is signed', async (module) =>
		withStore(module, async (store) => {
			for (const wrong of [
				{ size: 1024 * 1024 + 1 },
				{ size: 0 },
				{ size: -5 },
				{ size: 1.5 },
				{ size: Number.NaN },
				{ contentType: 'text/html' },
				{ contentType: 'image/svg+xml' },
			]) {
				const error = await rejection(
					store.uploadUrl({ key: 'a/x.png', contentType: 'image/png', size: 10, ...wrong }),
					JSON.stringify(wrong),
				);
				same(error.kind, 'limit', `kind for ${JSON.stringify(wrong)}`);
			}
			const exact = await store.uploadUrl({ key: 'a/x.png', contentType: 'image/webp', size: 1024 * 1024 });
			expect(exact.url, 'exactly 1 MB was refused');
		}),
	);
	failure('addresses stop working after a few minutes and fit one key and one method', async (module) =>
		withStore(module, async (store, remote) => {
			const up = await ask(store);
			await upload(up, png);
			const down = await store.downloadUrl('a/one.png');
			expect((await fetch(down.replace('one.png', 'two.png'))).status >= 400, 'another key');
			expect((await fetch(down, { method: 'DELETE' })).status >= 400, 'another method');
			remote.clockShift = 16 * 60 * 1000;
			same([(await upload(up, png)).status, (await fetch(down)).status], [403, 403], 'after 16 minutes');
		}),
	);
	failure('a missing file is not_found', async (module) =>
		withStore(module, async (store) => {
			same((await rejection(store.head('a/none.png'), 'head')).kind, 'not_found', 'kind');
		}),
	);
	failure('wrong credentials and a wrong bucket', async (module) => {
		const remote = await startStore(credentials);
		try {
			for (const wrong of [{ accessKeyId: 'OTHER' }, { secretAccessKey: 'other' }]) {
				const store = module.openStore({ endpoint: remote.endpoint, ...credentials, ...wrong });
				for (const call of [store.head('a/x.png'), store.list('a/')]) {
					const error = await rejection(call, JSON.stringify(wrong));
					same(error.kind, 'credentials', `kind for ${JSON.stringify(wrong)}`);
					expect(!error.message.includes(credentials.secretAccessKey), 'the error shows the secret');
				}
			}
		} finally {
			await remote.close();
		}
	});
	failure('overloaded, unreachable and silent: unavailable, within ten seconds', async (module) => {
		const remote = await startStore(credentials);
		const store = module.openStore({ endpoint: remote.endpoint, ...credentials });
		const kindWithin = async (label) =>
			same((await rejection(within(store.head('a/x.png'), 11_000, label), label)).kind, 'unavailable', label);
		try {
			remote.answer = (response) => response.writeHead(503).end();
			await kindWithin('overloaded');
			remote.answer = () => {};
			await kindWithin('silent');
		} finally {
			await remote.close();
		}
		await kindWithin('unreachable');
	});
	failure('without settings the application starts and every call says credentials', async (module) => {
		for (const missing of ['endpoint', 'bucket', 'accessKeyId', 'secretAccessKey']) {
			const store = module.openStore({ endpoint: 'http://localhost:9', ...credentials, [missing]: '' });
			for (const call of [
				() => ask(store),
				() => store.downloadUrl('a'),
				() => store.head('a'),
				() => store.list('a'),
				() => store.remove('a'),
			])
				same((await rejection((async () => call())(), `no ${missing}`)).kind, 'credentials', `kind without ${missing}`);
		}
	});
});
