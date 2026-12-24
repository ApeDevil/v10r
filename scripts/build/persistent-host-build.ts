/** Vercel starts jobs over HTTP, so its functions leave out what only a long-running process uses. */
export const buildsForPersistentHost = (adapter: { name: string }) => adapter.name !== '@sveltejs/adapter-vercel';
