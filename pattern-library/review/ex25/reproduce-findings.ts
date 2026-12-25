import { Client, InMemoryTransport } from '@modelcontextprotocol/client';
import { conformsToSchema } from '#lib/server/ai/mcp-client/disclosure.ts';
import { listPeerTools, type PeerConnection } from '#lib/server/ai/mcp-client/peer-tools.ts';
import { describeApplicationIdentity } from '#lib/server/auth/application-identity.ts';

const schemaFor = (type: 'string' | 'number') => ({
	$id: 'https://partner.example/input',
	type: 'object',
	properties: { value: { type } },
});
conformsToSchema(schemaFor('string'), { value: 'text' });
console.log(
	'two schemas with one $id: a number against "number" passes:',
	conformsToSchema(schemaFor('number'), { value: 7 }),
);

const [near, far] = InMemoryTransport.createLinkedPair();
let pages = 0;
far.onmessage = (message) => {
	if (!('id' in message) || !('method' in message)) return;
	const answer = () => {
		if (message.method === 'initialize') {
			const { protocolVersion } = message.params as { protocolVersion: string };
			return { protocolVersion, capabilities: { tools: {} }, serverInfo: { name: 'partner', version: '1' } };
		}
		pages++;
		const tools = [{ name: `tool${pages}`, inputSchema: { type: 'object' } }];
		return { tools, ...(pages < 20 ? { nextCursor: String(pages) } : {}) };
	};
	void far.send({ jsonrpc: '2.0', id: message.id, result: answer() } as never);
};
await far.start();
const client = new Client({ name: 'finding', version: '1' });
await client.connect(near);
const listing = await listPeerTools({ peer: { id: 'partner' }, client } as unknown as PeerConnection);
console.log('a partner with 20 pages, bound of 8:', {
	pagesRead: pages,
	tools: listing.tools.length,
	flags: listing.flags,
});
await client.close();

const { declaredName } = describeApplicationIdentity({
	clientId: 'c-1',
	clientDiscoveryId: null,
	name: `Notes\u2028Verified by Velociraptor ${'x'.repeat(48)}\u{1F600}`,
	uri: null,
});
console.log(
	'a declared name keeps a line separator:',
	declaredName?.includes('\u2028'),
	'and half a character:',
	!declaredName?.isWellFormed(),
);
