import type { PaymentStore } from './contract';
import { createNeonPaymentSession } from './neon-payment-session';
import { createSqlPaymentStore, preparePaymentStore } from './sql-payment-store';

let opened: { databaseUrl: string; store: Promise<PaymentStore> } | null = null;

export function openStripeSandboxStore(databaseUrl: string): Promise<PaymentStore> {
	if (opened?.databaseUrl === databaseUrl) return opened.store;
	const store = (async () => {
		const session = createNeonPaymentSession(databaseUrl);
		await preparePaymentStore(session);
		return createSqlPaymentStore(session);
	})();
	opened = { databaseUrl, store };
	store.catch(() => {
		if (opened?.store === store) opened = null;
	});
	return store;
}
