export type Fields = Record<'title' | 'body', string>;

/** What Superforms does to a form's data and its tainted state, as read in `superForm.js`. */
export function superformsDouble(loaded: Fields) {
	let data = { ...loaded };
	let clean = { ...loaded };
	let tainted: Record<string, true | undefined> | undefined;
	const followers = new Set<(data: Fields) => void>();
	const tell = () => {
		for (const follow of followers) follow(data);
	};
	return {
		form: {
			subscribe(follow: (data: Fields) => void) {
				follow(data);
				followers.add(follow);
				return () => void followers.delete(follow);
			},
			set(next: Fields) {
				tainted ??= {};
				for (const name of ['title', 'body'] as const) {
					if (next[name] !== data[name]) tainted[name] = next[name] === clean[name] ? undefined : true;
				}
				data = { ...next };
				tell();
			},
		},
		tainted: {
			subscribe(follow: (value: unknown) => void) {
				follow(tainted);
				return () => {};
			},
		},
		get data() {
			return data;
		},
		replace(next: Fields) {
			tainted = undefined;
			clean = { ...next };
			data = { ...next };
			tell();
		},
	};
}
