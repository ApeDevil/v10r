/** The `data` of an API answer; a refusal throws the server's own message, or `failure`. */
export async function readApiData<T>(res: Response, failure: string): Promise<T> {
	const body = await res.json().catch(() => null);
	if (!res.ok || !body?.data) throw new Error(body?.error?.message || failure);
	return body.data;
}
