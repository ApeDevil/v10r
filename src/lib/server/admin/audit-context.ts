export interface AuditableUser {
	id: string;
	email: string;
}

/** Call only after requireAdmin(). */
export function getAuditContext(user: AuditableUser | null | undefined, clientIp: string) {
	if (!user) throw new Error('User required for audit context');
	return {
		actorId: user.id,
		actorEmail: user.email,
		ipAddress: clientIp,
	};
}
