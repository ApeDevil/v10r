import { createServer } from 'node:http';

export async function startAssistant() {
	const asked = [];
	const assistant = { asked, reply: ({ name }) => ({ body: JSON.stringify({ notes: `Checked: ${name}` }) }) };
	const server = createServer(async (request, response) => {
		let text = '';
		for await (const part of request) text += part;
		let input;
		try {
			input = JSON.parse(text);
		} catch {
			input = {};
		}
		asked.push(input);
		const answer = await assistant.reply(input);
		if (!answer) return;
		response.writeHead(answer.status ?? 200, { 'content-type': 'application/json' }).end(answer.body);
	});
	await new Promise((done) => server.listen(0, '127.0.0.1', done));
	assistant.address = `http://127.0.0.1:${server.address().port}/`;
	assistant.stop = async () => {
		server.closeAllConnections();
		server.close();
	};
	return assistant;
}
