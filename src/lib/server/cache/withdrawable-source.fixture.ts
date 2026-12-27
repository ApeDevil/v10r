/** One published text with its revision; answers can be held back and the source can go down. */
export function createWithdrawableSource() {
	let published: { text: string; revision: string } | null = { text: 'first', revision: 'r1' };
	let revisions = 1;
	let answering = Promise.resolve();
	const asked = { revision: 0, text: 0 };
	let down = false;
	return {
		asked,
		withdraw: () => {
			published = null;
		},
		publish: (text: string) => {
			published = { text, revision: `r${++revisions}` };
		},
		fail: (next: boolean) => {
			down = next;
		},
		holdAnswers() {
			const { promise, resolve } = Promise.withResolvers<void>();
			answering = promise;
			return () => {
				answering = Promise.resolve();
				resolve();
			};
		},
		async revision() {
			asked.revision++;
			if (down) throw new Error('source down');
			return published?.revision ?? null;
		},
		async text() {
			asked.text++;
			if (down) throw new Error('source down');
			const read = published;
			await answering;
			if (!read) throw new Error('withdrawn');
			return read.text;
		},
	};
}

export type WithdrawableSource = ReturnType<typeof createWithdrawableSource>;
