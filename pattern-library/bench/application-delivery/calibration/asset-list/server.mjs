import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';

const FILES = { '/': ['index.html', 'text/html'], '/page.js': ['page.js', 'text/javascript'] };

createServer((request, response) => {
	const [file, type] = FILES[new URL(request.url, 'http://x').pathname] ?? [];
	if (!file) return response.writeHead(404).end();
	response
		.writeHead(200, { 'content-type': `${type}; charset=utf-8` })
		.end(readFileSync(new URL(file, import.meta.url)));
}).listen(process.env.PORT);
