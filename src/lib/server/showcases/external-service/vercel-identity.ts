/** Obtains a short-lived token that names this app to `audience`. */
export type IssueIdentityToken = (audience: string) => Promise<string>;

export const issueVercelIdentityToken: IssueIdentityToken = async (audience) => {
	const { getVercelOidcToken } = await import('@vercel/oidc');
	return getVercelOidcToken({ audience });
};
