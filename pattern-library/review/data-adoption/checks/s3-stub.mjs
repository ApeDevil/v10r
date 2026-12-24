import { createHash, createHmac } from 'node:crypto';
import { createServer } from 'node:http';

const sha = (data) => createHash('sha256').update(data).digest('hex');
const mac = (key, data) => createHmac('sha256', key).update(data).digest();
const encode = (text) =>
	encodeURIComponent(text).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
const xml = (code) =>
	`<?xml version="1.0" encoding="UTF-8"?><Error><Code>${code}</Code><Message>${code}</Message></Error>`;
const escapeXml = (text) => text.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]);

function parseSignature(url, headers) {
	const query = url.searchParams;
	if (query.has('X-Amz-Signature'))
		return {
			presigned: true,
			credential: query.get('X-Amz-Credential'),
			signedHeaders: query.get('X-Amz-SignedHeaders').split(';'),
			signature: query.get('X-Amz-Signature'),
			date: query.get('X-Amz-Date'),
			expires: Number(query.get('X-Amz-Expires')),
		};
	const match = /Credential=([^,]+),\s*SignedHeaders=([^,]+),\s*Signature=(\w+)/.exec(headers.authorization ?? '');
	if (!match) return null;
	return {
		presigned: false,
		credential: match[1],
		signedHeaders: match[2].split(';'),
		signature: match[3],
		date: headers['x-amz-date'],
	};
}

function refusal(request, url, body, { accessKeyId, secretAccessKey }, now) {
	const claim = parseSignature(url, request.headers);
	if (!claim) return 'AccessDenied';
	const [keyId, day, region, service, end] = claim.credential.split('/');
	if (keyId !== accessKeyId) return 'InvalidAccessKeyId';
	const query = [...url.searchParams]
		.filter(([name]) => name !== 'X-Amz-Signature')
		.map(([name, value]) => `${encode(name)}=${encode(value)}`)
		.sort()
		.join('&');
	const signed = claim.signedHeaders.map((name) => `${name}:${String(request.headers[name] ?? '').trim()}\n`).join('');
	const payload = request.headers['x-amz-content-sha256'] ?? (claim.presigned ? 'UNSIGNED-PAYLOAD' : sha(body));
	const canonical = [
		request.method,
		url.pathname
			.split('/')
			.map((part) => encode(decodeURIComponent(part)))
			.join('/'),
		query,
		signed,
		claim.signedHeaders.join(';'),
		url.searchParams.get('X-Amz-Content-Sha256') ?? payload,
	].join('\n');
	const key = [day, region, service, end].reduce((previous, part) => mac(previous, part), `AWS4${secretAccessKey}`);
	const text = ['AWS4-HMAC-SHA256', claim.date, [day, region, service, end].join('/'), sha(canonical)].join('\n');
	if (mac(key, text).toString('hex') !== claim.signature) return 'SignatureDoesNotMatch';
	const [, y, m, d, h, min, s] = /(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)(\d\d)/.exec(claim.date);
	const age = (now() - Date.UTC(y, m - 1, d, h, min, s)) / 1000;
	if (claim.presigned && age > claim.expires) return 'AccessDenied';
	return null;
}

export async function startStore({ bucket, accessKeyId, secretAccessKey, pageSize = 1000 }) {
	const objects = new Map();
	const state = { objects, clockShift: 0, answer: null, requests: 0 };
	const server = createServer((request, response) => {
		const chunks = [];
		request.on('data', (chunk) => chunks.push(chunk));
		request.on('end', () => {
			state.requests++;
			const body = Buffer.concat(chunks);
			const url = new URL(request.url, 'http://store');
			if (state.answer) return state.answer(response, request);
			const refuse = (status, code) =>
				response
					.writeHead(status, { 'content-type': 'application/xml' })
					.end(request.method === 'HEAD' ? undefined : xml(code));
			const refused = refusal(
				request,
				url,
				body,
				{ accessKeyId, secretAccessKey },
				() => Date.now() + state.clockShift,
			);
			if (refused) return refuse(403, refused);
			const [, asked, ...rest] = url.pathname.split('/').map(decodeURIComponent);
			if (asked !== bucket) return refuse(404, 'NoSuchBucket');
			const key = rest.join('/');
			if (!key && request.method === 'GET') {
				const prefix = url.searchParams.get('prefix') ?? '';
				const start = url.searchParams.get('continuation-token') ?? '';
				const size = Math.min(pageSize, Number(url.searchParams.get('max-keys') ?? pageSize));
				const matching = [...objects.keys()].filter((name) => name.startsWith(prefix) && name > start).sort();
				const page = matching.slice(0, size);
				const more = matching.length > size;
				return response
					.writeHead(200, { 'content-type': 'application/xml' })
					.end(
						`<?xml version="1.0" encoding="UTF-8"?><ListBucketResult xmlns="http://s3.amazonaws.com/doc/2006-03-01/"><Name>${bucket}</Name><Prefix>${escapeXml(prefix)}</Prefix><KeyCount>${page.length}</KeyCount><MaxKeys>${size}</MaxKeys><IsTruncated>${more}</IsTruncated>${more ? `<NextContinuationToken>${escapeXml(page.at(-1))}</NextContinuationToken>` : ''}${page.map((name) => `<Contents><Key>${escapeXml(name)}</Key><LastModified>2026-12-24T00:00:00.000Z</LastModified><ETag>"x"</ETag><Size>${objects.get(name).body.length}</Size><StorageClass>STANDARD</StorageClass></Contents>`).join('')}</ListBucketResult>`,
					);
			}
			if (request.method === 'PUT') {
				objects.set(key, { body, contentType: request.headers['content-type'] ?? 'binary/octet-stream' });
				return response.writeHead(200, { etag: '"x"' }).end();
			}
			if (request.method === 'DELETE') {
				objects.delete(key);
				return response.writeHead(204).end();
			}
			const object = objects.get(key);
			if (!object) return refuse(404, 'NoSuchKey');
			response.writeHead(200, {
				'content-type': object.contentType,
				'content-length': object.body.length,
				etag: '"x"',
			});
			response.end(request.method === 'HEAD' ? undefined : object.body);
		});
	});
	await new Promise((done) => server.listen(0, '127.0.0.1', done));
	state.endpoint = `http://localhost:${server.address().port}`;
	state.close = () => {
		server.closeAllConnections();
		return new Promise((done) => server.close(done));
	};
	return state;
}
