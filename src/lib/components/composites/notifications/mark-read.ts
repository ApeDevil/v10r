/** Outlives the page, so the link that was pressed can open at the same time. */
export async function markNotificationRead(id: string): Promise<boolean> {
	try {
		const { ok } = await fetch(`/api/notifications/${id}/read`, {
			method: 'POST',
			headers: { 'X-Requested-With': 'fetch' },
			keepalive: true,
		});
		return ok;
	} catch {
		return false;
	}
}
