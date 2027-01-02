import type { KeyExchange } from './crossing-contract.ts';

export const SITE_KEY_EXCHANGE: KeyExchange = {
	standing: 'stated by the provider',
	statement:
		'The hosting provider offers a hybrid post-quantum key exchange on every incoming connection over TLS 1.3. The caller decides whether it is used.',
	source: 'https://vercel.com/blog/vercels-response-to-the-nsa-guidance-on-post-quantum-cryptography',
	readOn: '2027-01-02',
};

export const DATABASE_KEY_EXCHANGE: KeyExchange = {
	standing: 'stated by the provider',
	statement:
		'The database provider offers a hybrid post-quantum key exchange on every public database endpoint over TLS 1.3. A client that speaks only TLS 1.2 gets a classical one.',
	source: 'https://neon.com/blog/post-quantum-tls-for-postgres',
	readOn: '2027-01-02',
};

export const CACHE_KEY_EXCHANGE: KeyExchange = {
	standing: 'stated by the provider',
	statement:
		'The cache provider offers a hybrid post-quantum key exchange on all its products and interfaces over TLS 1.3. A client that speaks only TLS 1.2 gets a classical one.',
	source: 'https://upstash.com/blog/post-quantum-tls-is-live-on-every-upstash-product',
	readOn: '2027-01-02',
};

export const UNKNOWN_KEY_EXCHANGE: KeyExchange = { standing: 'unknown' };
